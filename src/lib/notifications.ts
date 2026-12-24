import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications, users, type User } from "@/db/schema";
import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/lib/dictionaries";

export type NotificationKind = "incident" | "reminder" | "mention" | "system" | "alert";

type Content = {
  kind: NotificationKind;
  title: string;
  body?: string | null;
  href?: string | null;
  icon?: string | null;
};

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Fixed content, or a builder that receives the recipient's own language. */
type ContentFor = Content | ((t: Translate, locale: Locale) => Content);

async function insertFor(recipients: Pick<User, "id" | "locale">[], content: ContentFor) {
  if (recipients.length === 0) return;
  await db.insert(notifications).values(
    recipients.map((recipient) => {
      const locale = isLocale(recipient.locale) ? recipient.locale : DEFAULT_LOCALE;
      const item = typeof content === "function" ? content((key, vars) => translate(locale, key, vars), locale) : content;
      return {
        userId: recipient.id,
        kind: item.kind,
        title: item.title,
        body: item.body ?? null,
        href: item.href ?? null,
        icon: item.icon ?? null,
      };
    }),
  );
}

export async function notifyUsers(userIds: number[], content: ContentFor) {
  if (userIds.length === 0) return;
  const recipients = await db
    .select({ id: users.id, locale: users.locale })
    .from(users)
    .where(and(eq(users.active, true), inArray(users.id, [...new Set(userIds)])));
  await insertFor(recipients, content);
}

/** Notify every active user that holds one of the given roles. */
export async function notifyRoles(roles: User["role"][], content: ContentFor) {
  const recipients = await db
    .select({ id: users.id, locale: users.locale })
    .from(users)
    .where(and(eq(users.active, true), inArray(users.role, roles)));
  await insertFor(recipients, content);
}

export async function listNotifications(userId: number, limit = 30) {
  const [items, unread] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
  ]);
  return { items, unread: Number(unread[0]?.count ?? 0) };
}

export async function markNotificationRead(userId: number, id: number) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
}

export async function markAllNotificationsRead(userId: number) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}
