import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications, users } from "@/db/schema";

export type NotificationKind = "incident" | "reminder" | "mention" | "system" | "alert";

export async function notifyUser(input: {
  userId: number;
  kind: NotificationKind;
  title: string;
  body?: string | null;
  href?: string | null;
  icon?: string | null;
}) {
  await db.insert(notifications).values({
    userId: input.userId,
    kind: input.kind,
    title: input.title,
    body: input.body ?? null,
    href: input.href ?? null,
    icon: input.icon ?? null,
  });
}

/** Notify every active user that holds one of the given roles. */
export async function notifyRoles(
  roles: string[],
  input: {
    kind: NotificationKind;
    title: string;
    body?: string | null;
    href?: string | null;
    icon?: string | null;
  },
) {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.active, true), inArray(users.role, roles as ("admin" | "editor" | "viewer")[])));
  if (rows.length === 0) return;
  await db.insert(notifications).values(
    rows.map((row) => ({
      userId: row.id,
      kind: input.kind,
      title: input.title,
      body: input.body ?? null,
      href: input.href ?? null,
      icon: input.icon ?? null,
    })),
  );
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
