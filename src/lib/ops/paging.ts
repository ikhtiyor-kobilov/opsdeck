import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { alerts, escalationPolicies, services, users, type Alert, type EscalationStep, type User } from "@/db/schema";
import { background } from "@/lib/background";
import { baseUrl } from "@/lib/base-url";
import { isLocale, translate } from "@/lib/dictionaries";
import { notifyUsers } from "@/lib/notifications";
import { dueSteps, parseTarget, stepsFor } from "@/lib/ops/escalation";
import { alertText } from "@/lib/ops/service-board";
import { onDutyUser } from "@/lib/ops/oncall-store";
import { getSettings } from "@/lib/settings";
import { escapeHtml, sendTelegramMessage, wantsTelegram } from "@/lib/telegram";

type Recipient = Pick<User, "id" | "role" | "locale" | "telegramChatId" | "telegramEnabled" | "preferences">;

const recipientColumns = {
  id: users.id,
  role: users.role,
  preferences: users.preferences,
  locale: users.locale,
  telegramChatId: users.telegramChatId,
  telegramEnabled: users.telegramEnabled,
};

async function resolveRecipients(target: string): Promise<Recipient[]> {
  const parsed = parseTarget(target);
  if (!parsed || parsed.type === "channel") return [];
  const userId = parsed.type === "user" ? parsed.userId : parsed.type === "schedule" ? await onDutyUser(parsed.scheduleId) : null;
  if (userId !== null) return db.select(recipientColumns).from(users).where(and(eq(users.active, true), eq(users.id, userId)));
  // A gap in the schedule must not swallow the page.
  const role = parsed.type === "role" ? parsed.role : "admin";
  return db.select(recipientColumns).from(users).where(and(eq(users.active, true), sql`${users.role}::text = ${role}`));
}

const ICON = { critical: "🔴", warning: "🟠", info: "🔵" } as const;

async function page(alert: Alert, steps: EscalationStep[], level: number) {
  const lists = await Promise.all(steps.map((step) => resolveRecipients(step.target)));
  const recipients = [...new Map(lists.flat().map((r) => [r.id, r])).values()];

  await notifyUsers(
    recipients.map((r) => r.id),
    (t, locale) => ({
      kind: "alert",
      title: `${t(`al.sev.${alert.severity}`)}: ${alertText(alert.title, alert.source, locale, t)}`,
      body: level > 0 ? t("n.escalated", { level: level + 1 }) : alert.description && alertText(alert.description, alert.source, locale, t),
      href: `/alerts?focus=${alert.id}`,
      icon: "alert",
    }),
  );

  background("alert telegram", async () => {
    const { telegram } = await getSettings();
    if (!telegram.botToken) return;
    const [service] = alert.serviceId
      ? await db.select({ name: services.name }).from(services).where(eq(services.id, alert.serviceId))
      : [];
    const chats = new Map<string, string>();
    for (const r of recipients) if (await wantsTelegram(r, "alerts")) chats.set(r.telegramChatId!, r.locale);
    if (steps.some((step) => step.target === "channel") && telegram.defaultChatId) chats.set(telegram.defaultChatId, "uz");
    await Promise.all(
      [...chats].map(([chat, rawLocale]) => {
        const locale = isLocale(rawLocale) ? rawLocale : "uz";
        const say = (text: string) => escapeHtml(alertText(text, alert.source, locale, (key) => translate(locale, key)).slice(0, 600));
        const lines = [
          `${ICON[alert.severity]} <b>${say(alert.title)}</b>`,
          service ? escapeHtml(service.name) : null,
          alert.description ? say(alert.description) : null,
          level > 0 ? translate(locale, "n.escalated", { level: level + 1 }) : null,
          escapeHtml(`${baseUrl()}/alerts?focus=${alert.id}`),
        ].filter(Boolean);
        return sendTelegramMessage(chat, lines.join("\n"), {
          buttons: [{ text: translate(locale, "al.ack"), data: `ack:${alert.id}` }],
        });
      }),
    );
  });
}

/** The steps of an alert, from its policy or from the on-call schedule of its service. */
export async function loadRouting() {
  const [policies, rows] = await Promise.all([
    db.select().from(escalationPolicies).where(eq(escalationPolicies.active, true)),
    db.select({ id: services.id, scheduleId: services.scheduleId }).from(services).where(isNotNull(services.scheduleId)),
  ]);
  const scheduleOf = new Map(rows.map((row) => [row.id, row.scheduleId]));
  return (alert: Pick<Alert, "severity" | "serviceId">) => stepsFor(alert, policies, alert.serviceId === null ? null : (scheduleOf.get(alert.serviceId) ?? null));
}

/**
 * Fires every escalation step that has come due on unacknowledged alerts. The
 * level bump doubles as the claim: whoever moves it does the paging, so a
 * sweep racing with an ingest request never pages twice.
 */
export async function runEscalations(onlyIds?: number[]) {
  const firing = await db
    .select()
    .from(alerts)
    .where(and(eq(alerts.status, "firing"), onlyIds ? inArray(alerts.id, onlyIds) : sql`true`))
    .limit(500);
  if (firing.length === 0) return 0;

  const stepsOf = await loadRouting();
  const now = new Date();
  let paged = 0;
  for (const alert of firing) {
    const due = dueSteps(stepsOf(alert), alert.escalationLevel, alert.firingSince, now);
    if (due.length === 0) continue;
    const [claimed] = await db
      .update(alerts)
      .set({ escalationLevel: alert.escalationLevel + due.length, lastEscalatedAt: now })
      .where(and(eq(alerts.id, alert.id), eq(alerts.status, "firing"), eq(alerts.escalationLevel, alert.escalationLevel)))
      .returning({ id: alerts.id });
    if (!claimed) continue;
    await page(alert, due, alert.escalationLevel);
    paged += 1;
  }
  return paged;
}
