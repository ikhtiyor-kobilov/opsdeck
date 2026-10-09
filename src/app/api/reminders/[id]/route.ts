import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { reminders } from "@/db/schema";
import { apiError, json, readBody, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { sweepReminders } from "@/lib/scheduler";
import { z } from "zod";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export const PATCH = withWriter(async ({ user, request, params }) => {
  const { id } = await params;
  const reminderId = Number(id);
  if (!Number.isInteger(reminderId)) return apiError("Invalid reminder id", 400);

  const rows = await db
    .select()
    .from(reminders)
    .where(and(eq(reminders.id, reminderId), eq(reminders.userId, user.id)))
    .limit(1);
  const reminder = rows[0];
  if (!reminder) return apiError("Reminder not found", 404);

  const input = await readBody(
    request,
    z.object({
      done: z.boolean().optional(),
      snoozeMinutes: z.number().int().min(1).max(10080).optional(),
      title: z.string().min(3).max(200).optional(),
      notes: z.string().max(1000).nullable().optional(),
      dueAt: z.string().optional(),
    }),
  );

  const [updated] = await db
    .update(reminders)
    .set({
      doneAt: input.done ? new Date() : input.done === false ? null : reminder.doneAt,
      snoozedUntil: input.snoozeMinutes
        ? new Date(Date.now() + input.snoozeMinutes * 60_000)
        : reminder.snoozedUntil,
      notifiedAt: input.snoozeMinutes ? null : reminder.notifiedAt,
      title: input.title ?? reminder.title,
      notes: input.notes === undefined ? reminder.notes : input.notes,
      dueAt: input.dueAt ? new Date(input.dueAt) : reminder.dueAt,
    })
    .where(eq(reminders.id, reminderId))
    .returning();

  if (input.done) {
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "completed",
      entity: "reminder",
      entityId: reminderId,
      summary: `completed “${updated.title}”`,
    });
  }

  if (input.snoozeMinutes) void sweepReminders();

  return json({ reminder: updated });
});

export const DELETE = withWriter(async ({ user, params }) => {
  const { id } = await params;
  const reminderId = Number(id);
  if (!Number.isInteger(reminderId)) return apiError("Invalid reminder id", 400);
  const [deleted] = await db
    .delete(reminders)
    .where(and(eq(reminders.id, reminderId), eq(reminders.userId, user.id)))
    .returning();
  if (!deleted) return apiError("Reminder not found", 404);
  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "removed",
    entity: "reminder",
    entityId: reminderId,
    summary: `removed alarm “${deleted.title}”`,
  });
  return json({ ok: true });
});
