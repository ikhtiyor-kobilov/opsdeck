import { and, eq, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activityLog,
  incidents,
  notifications,
  oncallShifts,
  reminders,
  services,
  sessions,
  users,
} from "@/db/schema";
import { notifyRoles, notifyUser } from "@/lib/notifications";
import { getSettings } from "@/lib/settings";
import { durationBetween } from "@/lib/utils";
import {
  handleTelegramUpdate,
  incidentEscalationMessage,
  oncallHandoverMessage,
  pollTelegramUpdates,
  reminderMessage,
  sendTelegramMessage,
  sendTelegramToDefaultChat,
  telegramAudience,
  type TelegramUpdate,
} from "@/lib/telegram";

const SWEEP_INTERVAL_MS = 20_000;
const POLL_INTERVAL_MS = 2_500;

const globalForScheduler = globalThis as typeof globalThis & {
  __opsdeckSchedulerTimer?: ReturnType<typeof setInterval>;
  __opsdeckTelegramPollTimer?: ReturnType<typeof setInterval>;
  __opsdeckTelegramOffset?: number;
  __opsdeckSweepRunning?: boolean;
  __opsdeckOncallSweepRunning?: boolean;
  __opsdeckLastSweepAt?: number;
  __opsdeckRetentionTimer?: ReturnType<typeof setInterval>;
};

/**
 * Reminder sweep + Telegram delivery. Runs in-process (self-hosted single
 * container) and is also exposed through `POST /api/cron/reminders` for
 * external schedulers. All claims are idempotent.
 */
export async function sweepReminders() {
  if (globalForScheduler.__opsdeckSweepRunning) return { claimed: 0 };
  globalForScheduler.__opsdeckSweepRunning = true;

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
    const baseUrl = process.env.APP_URL ?? "http://localhost:3000";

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

      await notifyUser({
        userId: reminder.userId,
        kind: "reminder",
        title: reminder.title,
        body: reminder.notes,
        href: "/reminders",
        icon: "alarm",
      });

      const wantsTelegram =
        reminder.channelId === "telegram" && appSettings.telegram.alertOnReminders;

      if (wantsTelegram && appSettings.telegram.botToken) {
        const chatId =
          reminder.telegramChatId && reminder.telegramEnabled !== false
            ? reminder.telegramChatId
            : appSettings.telegram.defaultChatId;
        const result = await sendTelegramMessage(
          chatId,
          reminderMessage({
            title: reminder.title,
            notes: reminder.notes,
            dueAt: reminder.dueAt,
            url: link,
          }),
        );
        if (!result.ok) {
          await db.insert(activityLog).values({
            actorName: "system",
            verb: "failed",
            entity: "reminder",
            entityId: reminder.id,
            summary: `Telegram delivery failed for “${reminder.title}”: ${result.error}`,
          });
        }
      }
    }

    return { claimed: due.length };
  } catch (error) {
    console.error("[scheduler] sweep failed:", error instanceof Error ? error.message : error);
    return { claimed: 0 };
  } finally {
    globalForScheduler.__opsdeckSweepRunning = false;
    globalForScheduler.__opsdeckLastSweepAt = Date.now();
  }
}

/**
 * Notifies the responder whose on-call shift just started (Telegram + in-app).
 * Idempotency marker: an activity_log row with verb "paged" for the shift id.
 */
async function sweepOncallHandovers() {
  if (globalForScheduler.__opsdeckOncallSweepRunning) return;
  globalForScheduler.__opsdeckOncallSweepRunning = true;
  try {
    await sweepOncallHandoversInner();
  } finally {
    globalForScheduler.__opsdeckOncallSweepRunning = false;
  }
}

async function sweepOncallHandoversInner() {
  const appSettings = await getSettings();
  if (!appSettings.telegram.alertOnOncall) return;

  const baseUrl = process.env.APP_URL ?? "http://localhost:3000";
  const starting = await db
    .select({
      id: oncallShifts.id,
      rotation: oncallShifts.rotation,
      startsAt: oncallShifts.startsAt,
      endsAt: oncallShifts.endsAt,
      userId: oncallShifts.userId,
      userName: users.name,
      telegramChatId: users.telegramChatId,
      telegramEnabled: users.telegramEnabled,
      serviceName: services.name,
    })
    .from(oncallShifts)
    .innerJoin(users, eq(users.id, oncallShifts.userId))
    .leftJoin(services, eq(services.id, oncallShifts.serviceId))
    .where(
      and(
        sql`${oncallShifts.startsAt} <= now()`,
        sql`${oncallShifts.startsAt} > now() - interval '10 minutes'`,
      ),
    )
    .limit(10);

  for (const shift of starting) {
    // Atomic claim: the INSERT only commits a row when no "paged" marker for
    // this shift exists yet, so overlapping sweeps (even across requests)
    // can't both decide to page the same responder.
    const claimed = await db.execute(sql`
      INSERT INTO activity_log (actor_name, verb, entity, entity_id, summary)
      SELECT 'system', 'paged', 'oncall', ${shift.id},
        ${`notified ${shift.userName} that their ${shift.rotation} shift started`}
      WHERE NOT EXISTS (
        SELECT 1 FROM activity_log WHERE entity = 'oncall' AND entity_id = ${shift.id} AND verb = 'paged'
      )
      RETURNING id
    `);
    if (claimed.rows.length === 0) continue;

    await notifyUser({
      userId: shift.userId,
      kind: "alert",
      title: `Navbatchilik boshlandi: ${shift.rotation}`,
      body: shift.serviceName ?? null,
      href: "/oncall",
      icon: "oncall",
    });

    if (
      appSettings.telegram.botToken &&
      shift.telegramChatId &&
      shift.telegramEnabled !== false
    ) {
      void sendTelegramMessage(
        shift.telegramChatId,
        oncallHandoverMessage({
          name: shift.userName,
          rotation: shift.rotation,
          service: shift.serviceName,
          endsAt: shift.endsAt,
          url: `${baseUrl}/oncall`,
        }),
      );
    }
  }
}

/**
 * Pages the team when a SEV1 incident has been open past the configured
 * threshold. Idempotency marker: an activity_log row with verb "escalated"
 * for the incident id — same atomic-claim pattern as the on-call sweep.
 */
async function sweepSlaEscalations() {
  const appSettings = await getSettings();
  if (!appSettings.telegram.alertOnEscalation) return;

  const baseUrl = process.env.APP_URL ?? "http://localhost:3000";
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
        ${`escalated ${incident.ref} — open past the ${thresholdMinutes}m SEV1 threshold`}
      WHERE NOT EXISTS (
        SELECT 1 FROM activity_log WHERE entity = 'incident' AND entity_id = ${incident.id} AND verb = 'escalated'
      )
      RETURNING id
    `);
    if (claimed.rows.length === 0) continue;

    await notifyRoles(["admin", "editor"], {
      kind: "alert",
      title: `Eskalatsiya — ${incident.ref}`,
      body: incident.title,
      href: `/incidents/${incident.id}`,
      icon: "incident",
    });

    if (appSettings.telegram.botToken) {
      const message = incidentEscalationMessage({
        ref: incident.ref,
        title: incident.title,
        severity: incident.severity,
        openFor: durationBetween(incident.detectedAt, null),
        commander: incident.commanderName,
        url: `${baseUrl}/incidents/${incident.id}`,
      });
      await sendTelegramToDefaultChat(message).catch(() => undefined);
      const audience = await telegramAudience("incident").catch(() => []);
      await Promise.all(
        audience.map((member) => sendTelegramMessage(member.chatId as string, message).catch(() => undefined)),
      );
    }
  }
}

/** Telegram long-polling loop (works without a public webhook URL). */
async function pollTelegram() {
  const appSettings = await getSettings();
  if (!appSettings.telegram.botToken || !appSettings.telegram.pollingEnabled) return;

  const offset = globalForScheduler.__opsdeckTelegramOffset ?? 0;
  const result = await pollTelegramUpdates(offset, appSettings.telegram.botToken);
  if (!result.ok) {
    if (!result.error.includes("Conflict") && !result.error.includes("timeout")) {
      console.error("[telegram] poll failed:", result.error);
    }
    return;
  }

  const updates = (result.data ?? []) as TelegramUpdate[];
  for (const update of updates) {
    globalForScheduler.__opsdeckTelegramOffset = update.update_id + 1;
    await handleTelegramUpdate(update).catch((error) => {
      console.error("[telegram] update failed:", error instanceof Error ? error.message : error);
    });
  }
}

/**
 * Keeps the database tidy: drops expired sessions, read notifications older
 * than 90 days and audit rows older than 180 days. Runs once a day.
 */
async function sweepRetention() {
  const now = new Date();
  try {
    await db.delete(sessions).where(lt(sessions.expiresAt, now));
    const ninetyDays = new Date(now.getTime() - 90 * 24 * 3600 * 1000);
    await db.delete(notifications).where(lt(notifications.readAt, ninetyDays));
    const hundredEighty = new Date(now.getTime() - 180 * 24 * 3600 * 1000);
    await db.delete(activityLog).where(lt(activityLog.createdAt, hundredEighty));
  } catch (error) {
    console.error("[scheduler] retention failed:", error instanceof Error ? error.message : error);
  }
}

export function startScheduler() {
  if (globalForScheduler.__opsdeckSchedulerTimer) return;

  const sweepTimer = setInterval(() => {
    void sweepReminders();
    void sweepOncallHandovers();
    void sweepSlaEscalations();
  }, SWEEP_INTERVAL_MS);
  if (typeof sweepTimer.unref === "function") sweepTimer.unref();
  globalForScheduler.__opsdeckSchedulerTimer = sweepTimer;

  const pollTimer = setInterval(() => {
    void pollTelegram();
  }, POLL_INTERVAL_MS);
  if (typeof pollTimer.unref === "function") pollTimer.unref();
  globalForScheduler.__opsdeckTelegramPollTimer = pollTimer;

  // retention sweep: immediately and then once a day
  void sweepRetention();
  const retentionTimer = setInterval(() => {
    void sweepRetention();
  }, 24 * 60 * 60 * 1000);
  if (typeof retentionTimer.unref === "function") retentionTimer.unref();
  globalForScheduler.__opsdeckRetentionTimer = retentionTimer;
}

export function stopTelegramPolling() {
  if (globalForScheduler.__opsdeckTelegramPollTimer) {
    clearInterval(globalForScheduler.__opsdeckTelegramPollTimer);
    globalForScheduler.__opsdeckTelegramPollTimer = undefined;
  }
}

export async function telegramAudienceCount() {
  const audience = await telegramAudience("incident");
  return audience.length;
}

export async function reminderStats() {
  const rows = await db
    .select({
      total: sql<number>`count(*)::int`,
      overdue: sql<number>`count(*) filter (where due_at < now() and done_at is null)::int`,
      notified: sql<number>`count(*) filter (where notified_at is not null and done_at is null)::int`,
    })
    .from(reminders);
  return rows[0] ?? { total: 0, overdue: 0, notified: 0 };
}
