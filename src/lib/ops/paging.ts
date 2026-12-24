import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { alerts, escalationPolicies, services, users, type Alert, type EscalationStep, type User } from "@/db/schema";
import { background } from "@/lib/background";
import { baseUrl } from "@/lib/base-url";
import { isLocale, translate } from "@/lib/dictionaries";
import { notifyUsers } from "@/lib/notifications";
import { dueSteps, parseTarget, stepsFor } from "@/lib/ops/escalation";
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
  if (parsed.type === "user") {
    return db.select(recipientColumns).from(users).where(and(eq(users.active, true), eq(users.id, parsed.userId)));
  }
  return db.select(recipientColumns).from(users).where(and(eq(users.active, true), sql`${users.role}::text = ${parsed.role}`));
}

const ICON = { critical: "🔴", warning: "🟠", info: "🔵" } as const;

async function page(alert: Alert, steps: EscalationStep[], level: number) {
  const lists = await Promise.all(steps.map((step) => resolveRecipients(step.target)));
  const recipients = [...new Map(lists.flat().map((r) => [r.id, r])).values()];

  await notifyUsers(
    recipients.map((r) => r.id),
    (t) => ({
      kind: "alert",
      title: `${t(`al.sev.${alert.severity}`)}: ${alert.title}`,
      body: level > 0 ? t("n.escalated", { level: level + 1 }) : alert.description,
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
        const lines = [
          `${ICON[alert.severity]} <b>${escapeHtml(alert.title)}</b>`,
          service ? escapeHtml(service.name) : null,
          alert.description ? escapeHtml(alert.description.slice(0, 600)) : null,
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

  const policies = await db.select().from(escalationPolicies).where(eq(escalationPolicies.active, true));
  const now = new Date();
  let paged = 0;
  for (const alert of firing) {
    const due = dueSteps(stepsFor(alert, policies), alert.escalationLevel, alert.firingSince, now);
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
