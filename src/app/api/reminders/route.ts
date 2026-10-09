import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { incidents, reminders, users } from "@/db/schema";
import { json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { sweepReminders } from "@/lib/scheduler";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user }) => {
  const [open, done] = await Promise.all([
    db
      .select({
        id: reminders.id,
        title: reminders.title,
        notes: reminders.notes,
        dueAt: reminders.dueAt,
        channelId: reminders.channelId,
        notifiedAt: reminders.notifiedAt,
        snoozedUntil: reminders.snoozedUntil,
        incidentId: reminders.incidentId,
        incidentRef: incidents.ref,
        ownerName: users.name,
      })
      .from(reminders)
      .innerJoin(users, eq(users.id, reminders.userId))
      .leftJoin(incidents, eq(incidents.id, reminders.incidentId))
      .where(and(eq(reminders.userId, user.id), isNull(reminders.doneAt)))
      .orderBy(asc(reminders.dueAt))
      .limit(50),
    db
      .select({
        id: reminders.id,
        title: reminders.title,
        dueAt: reminders.dueAt,
        doneAt: reminders.doneAt,
      })
      .from(reminders)
      .where(and(eq(reminders.userId, user.id), isNotNull(reminders.doneAt)))
      .orderBy(desc(reminders.dueAt))
      .limit(15),
  ]);
  return json({ open, done });
});

export const POST = withWriter(async ({ user, request }) => {
  if (!canWrite(user, "reminder:manage")) return json({ error: "Insufficient permissions" }, 403);

  const input = await readBody(
    request,
    z.object({
      title: z.string().min(3).max(200),
      notes: z.string().max(1000).optional().nullable(),
      dueAt: z.string().min(10),
      channelId: z.enum(["app", "telegram"]).default("app"),
      incidentId: z.number().int().positive().nullable().optional(),
    }),
  );

  const [created] = await db
    .insert(reminders)
    .values({
      title: input.title,
      notes: input.notes ?? null,
      dueAt: new Date(input.dueAt),
      channelId: input.channelId,
      incidentId: input.incidentId ?? null,
      userId: user.id,
    })
    .returning();

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "scheduled",
    entity: "reminder",
    entityId: created.id,
    summary: `set an alarm for “${created.title}”`,
    meta: { dueAt: created.dueAt, channel: created.channelId },
  });

  // If the time is already in the past, deliver it on the next sweep.
  if (created.dueAt.getTime() <= Date.now()) void sweepReminders();

  return json({ reminder: created }, 201);
});

export const HEAD = withAuth(async () => new Response(null, { status: 204 }));
