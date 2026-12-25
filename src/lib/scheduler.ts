import { and, eq, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activityLog,
  alerts,
  backupRuns,
  incidents,
  notifications,
  reminders,
  sessions,
  users,
} from "@/db/schema";
import { background } from "@/lib/background";
import { isLeader } from "@/lib/leader";
import { baseUrl as publicBaseUrl } from "@/lib/base-url";
import { createLogger, serializeError } from "@/lib/logger";
import { notifyRoles, notifyUsers } from "@/lib/notifications";
import { pruneMonitorHistory, runDueMonitors } from "@/lib/ops/monitors";
import { foldSloBuckets } from "@/lib/ops/slos";
import { runOpsSweeps } from "@/lib/ops/sweeps";
import { getSettings } from "@/lib/settings";
import { durationBetween } from "@/lib/utils";
import {
  broadcastTelegram,
  incidentEscalationMessage,
  pollTelegramUpdates,
  reminderMessage,
  sayIn,
  sendTelegramMessage,
  telegramAudience,
  wantsTelegram,
  type TelegramUpdate,
} from "@/lib/telegram";
import { handleTelegramUpdate } from "@/lib/telegram-bot";

const log = createLogger("scheduler");

const SWEEP_INTERVAL_MS = 20_000;
const POLL_INTERVAL_MS = 2_500;
const PROBE_INTERVAL_MS = 5_000;

const globalForScheduler = globalThis as typeof globalThis & {
  __opscraftSchedulerTimer?: ReturnType<typeof setInterval>;
  __opscraftTelegramPollTimer?: ReturnType<typeof setInterval>;
  __opscraftTelegramBackoff?: { token: string; failures: number; until: number };
  __opscraftTelegramOffset?: { token: string; next: number };
  __opscraftTelegramPolling?: boolean;
  __opscraftSweepRunning?: boolean;
  __opscraftLastSweepAt?: number;
  __opscraftRetentionTimer?: ReturnType<typeof setInterval>;
};

/**
 * Reminder sweep + Telegram delivery. Runs in-process (self-hosted single
 * container) and is also exposed through `POST /api/cron/reminders` for
 * external schedulers. All claims are idempotent.
 */
export async function sweepReminders() {
  if (globalForScheduler.__opscraftSweepRunning) return { claimed: 0 };
  globalForScheduler.__opscraftSweepRunning = true;

  try {
    const now = new Date();
    const due = await db
      .select({
        id: reminders.id,
        title: reminders.title,
        notes: reminders.notes,
        dueAt: reminders.dueAt,
        channelId: reminders.channelId,
        incidentId: reminders.incidentId,
        userId: reminders.userId,
        telegramChatId: users.telegramChatId,
        telegramEnabled: users.telegramEnabled,
        preferences: users.preferences,
        role: users.role,
        timezone: users.timezone,
        locale: users.locale,
      })
      .from(reminders)
      .innerJoin(users, eq(users.id, reminders.userId))
      .where(
        and(
          isNull(reminders.notifiedAt),
          isNull(reminders.doneAt),
          or(isNull(reminders.snoozedUntil), lt(reminders.snoozedUntil, now)),
          lt(reminders.dueAt, now),
        ),
      )
      .limit(50);

    if (due.length === 0) return { claimed: 0 };

    const appSettings = await getSettings();
    const baseUrl = publicBaseUrl();

    for (const reminder of due) {
      const claimed = await db
        .update(reminders)
        .set({ notifiedAt: new Date() })
        .where(and(eq(reminders.id, reminder.id), isNull(reminders.notifiedAt)))
        .returning({ id: reminders.id });
      if (claimed.length === 0) continue;

      const link = reminder.incidentId
        ? `${baseUrl}/incidents/${reminder.incidentId}`
        : `${baseUrl}/reminders`;

      await notifyUsers([reminder.userId], {
        kind: "reminder",
        title: reminder.title,
        body: reminder.notes,
        href: "/reminders",
        icon: "alarm",
      });

      // Only ever to the person's own chat: a reminder is private, and the
      // default chat is usually a group.
      const { telegram } = appSettings;
      if (reminder.channelId !== "telegram" || !telegram.alertOnReminders || !telegram.botToken) continue;
      if (!(await wantsTelegram(reminder, "reminders"))) continue;
      const result = await sendTelegramMessage(
        reminder.telegramChatId!,
        reminderMessage(sayIn(reminder.locale), { title: reminder.title, notes: reminder.notes, dueAt: reminder.dueAt, timeZone: reminder.timezone, url: link }),
      );
      if (!result.ok) log.warn("reminder not delivered to telegram", { reminderId: reminder.id, error: result.error });
    }

    return { claimed: due.length };
  } catch (error) {
    log.error("reminder sweep failed", { err: serializeError(error) });
    return { claimed: 0 };
  } finally {
    globalForScheduler.__opscraftSweepRunning = false;
    globalForScheduler.__opscraftLastSweepAt = Date.now();
  }
}

/**
 * Pages the team when a SEV1 incident has been open past the configured
 * threshold. Idempotency marker: an activity_log row with verb "escalated"
 * for the incident id. The INSERT only commits a row when no marker exists yet,
 * so overlapping sweeps cannot page twice.
 */
async function sweepSlaEscalations() {
  const appSettings = await getSettings();

  const baseUrl = publicBaseUrl();
  const thresholdMinutes = appSettings.slaSev1Minutes;

  const overdue = await db
    .select({
      id: incidents.id,
      ref: incidents.ref,
      title: incidents.title,
      severity: incidents.severity,
      detectedAt: incidents.detectedAt,
      commanderName: users.name,
    })
    .from(incidents)
    .leftJoin(users, eq(users.id, incidents.commanderId))
    .where(
      and(
        eq(incidents.severity, "sev1"),
        ne(incidents.status, "resolved"),
        sql`${incidents.detectedAt} < now() - (${thresholdMinutes} || ' minutes')::interval`,
      ),
    )
    .limit(20);

  for (const incident of overdue) {
    const claimed = await db.execute(sql`
      INSERT INTO activity_log (actor_name, verb, entity, entity_id, summary)
      SELECT 'system', 'escalated', 'incident', ${incident.id},
        ${`escalated ${incident.ref}, open for more than ${thresholdMinutes} minutes`}
      WHERE NOT EXISTS (
        SELECT 1 FROM activity_log WHERE entity = 'incident' AND entity_id = ${incident.id} AND verb = 'escalated'
      )
      RETURNING id
    `);
    if (claimed.rows.length === 0) continue;

    await notifyRoles(["admin", "editor", "operator"], (t) => ({
      kind: "alert",
      title: t("n.sevEscalated", { ref: incident.ref, minutes: thresholdMinutes }),
      body: incident.title,
      href: `/incidents/${incident.id}`,
      icon: "incident",
    }));

    if (appSettings.telegram.botToken && appSettings.telegram.alertOnEscalation) {
      await broadcastTelegram("incidents", (say) =>
        incidentEscalationMessage(say, {
          ref: incident.ref,
          title: incident.title,
          severity: incident.severity,
          openFor: durationBetween(incident.detectedAt, new Date()),
          commander: incident.commanderName,
          url: `${baseUrl}/incidents/${incident.id}`,
        }),
      );
    }
  }
}

/** Telegram long-polling loop (works without a public webhook URL). */
async function pollTelegram() {
  // A slow call outlives the poll interval, and two overlapping getUpdates
  // calls would process the same commands twice.
  if (globalForScheduler.__opscraftTelegramPolling) return;
  globalForScheduler.__opscraftTelegramPolling = true;
  try {
    await pollTelegramOnce();
  } finally {
    globalForScheduler.__opscraftTelegramPolling = false;
  }
}

async function pollTelegramOnce() {
  const appSettings = await getSettings();
  const token = appSettings.telegram.botToken;
  if (!token || !appSettings.telegram.pollingEnabled) return;

  // A revoked token or an outage must not fill the log or hammer the API. A new
  // token is tried at once.
  const last = globalForScheduler.__opscraftTelegramBackoff;
  const backoff = last?.token === token ? last : undefined;
  if (backoff && Date.now() < backoff.until) return;

  // Every bot counts its updates from its own number: another bot's offset would drop messages.
  const position = globalForScheduler.__opscraftTelegramOffset;
  const offset = position?.token === token ? position.next : 0;
  const result = await pollTelegramUpdates(offset, token);
  if (!result.ok) {
    const failures = (backoff?.failures ?? 0) + 1;
    globalForScheduler.__opscraftTelegramBackoff = { token, failures, until: Date.now() + Math.min(POLL_INTERVAL_MS * 2 ** failures, 5 * 60_000) };
    if (failures === 1) log.warn("telegram poll failed, retrying at growing intervals", { error: result.error });
    return;
  }
  if (backoff) log.info("telegram poll works again", { failures: backoff.failures });
  globalForScheduler.__opscraftTelegramBackoff = undefined;

  const updates = (result.data ?? []) as TelegramUpdate[];
  for (const update of updates) {
    globalForScheduler.__opscraftTelegramOffset = { token, next: update.update_id + 1 };
    await handleTelegramUpdate(update).catch((error) => {
      log.error("telegram update failed", { err: serializeError(error) });
    });
  }
}

/**
 * Keeps the database tidy: drops expired sessions, read notifications older
 * than 90 days, and audit rows and unlinked resolved alerts older than 180
 * days. Runs once a day.
 */
async function sweepRetention() {
  const now = new Date();
  try {
    await db.delete(sessions).where(lt(sessions.expiresAt, now));
    const ninetyDays = new Date(now.getTime() - 90 * 24 * 3600 * 1000);
    await db.delete(notifications).where(lt(notifications.readAt, ninetyDays));
    const hundredEighty = new Date(now.getTime() - 180 * 24 * 3600 * 1000);
    await db.delete(activityLog).where(lt(activityLog.createdAt, hundredEighty));
    await db.delete(alerts).where(and(eq(alerts.status, "resolved"), lt(alerts.resolvedAt, hundredEighty), isNull(alerts.incidentId)));
    await db.delete(backupRuns).where(lt(backupRuns.at, new Date(now.getTime() - 400 * 24 * 3600 * 1000)));
    await pruneMonitorHistory();
    await foldSloBuckets();
  } catch (error) {
    log.error("retention failed", { err: serializeError(error) });
  }
}

export function startScheduler() {
  if (globalForScheduler.__opscraftSchedulerTimer) return;

  // Every replica ticks, only the advisory-lock holder works (src/lib/leader.ts).
  const sweepTimer = setInterval(() => {
    background("sweep", async () => {
      if (!(await isLeader())) return;
      const results = await Promise.allSettled([sweepReminders(), sweepSlaEscalations(), runOpsSweeps()]);
      for (const result of results) {
        if (result.status === "rejected") log.error("sweep failed", { err: serializeError(result.reason) });
      }
    });
  }, SWEEP_INTERVAL_MS);
  if (typeof sweepTimer.unref === "function") sweepTimer.unref();
  globalForScheduler.__opscraftSchedulerTimer = sweepTimer;

  const probeTimer = setInterval(() => {
    background("monitors", async () => {
      if (await isLeader()) await runDueMonitors();
    });
  }, PROBE_INTERVAL_MS);
  probeTimer.unref?.();

  const pollTimer = setInterval(() => {
    background("telegram poll", async () => {
      if (await isLeader()) await pollTelegram();
    });
  }, POLL_INTERVAL_MS);
  if (typeof pollTimer.unref === "function") pollTimer.unref();
  globalForScheduler.__opscraftTelegramPollTimer = pollTimer;

  // retention sweep: shortly after boot and then once a day (leader only)
  const retentionTick = () =>
    background("retention", async () => {
      if (await isLeader()) await sweepRetention();
    });
  setTimeout(retentionTick, 30_000).unref?.();
  const retentionTimer = setInterval(retentionTick, 24 * 60 * 60 * 1000);
  if (typeof retentionTimer.unref === "function") retentionTimer.unref();
  globalForScheduler.__opscraftRetentionTimer = retentionTimer;
}

export async function telegramAudienceCount() {
  const audience = await telegramAudience();
  return audience.length;
}
