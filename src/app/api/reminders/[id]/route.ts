import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { reminders } from "@/db/schema";
import { apiError, idParam, json, readBody, withPermission } from "@/lib/api";
import { sweepReminders } from "@/lib/scheduler";
import { reminderPatchSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const PATCH = withPermission("reminder:manage", async ({ user, request, params }) => {
  const mine = and(eq(reminders.id, idParam(params)), eq(reminders.userId, user.id));
  const { done, snoozeMinutes, dueAt, title, notes } = await readBody(request, reminderPatchSchema);
  const [current] = await db.select().from(reminders).where(mine).limit(1);
  if (!current) return apiError("Reminder not found", 404);

  const [updated] = await db
    .update(reminders)
    .set({
      title: title ?? current.title,
      notes: notes === undefined ? current.notes : notes || null,
      doneAt: done === undefined ? current.doneAt : done ? new Date() : null,
      dueAt: dueAt ? new Date(dueAt) : current.dueAt,
      snoozedUntil: snoozeMinutes ? new Date(Date.now() + snoozeMinutes * 60_000) : dueAt ? null : current.snoozedUntil,
      // A new time means it has to ring again.
      notifiedAt: snoozeMinutes || dueAt ? null : current.notifiedAt,
    })
    .where(mine)
    .returning();
  if (snoozeMinutes || dueAt) void sweepReminders();
  return json({ reminder: updated });
});

export const DELETE = withPermission("reminder:manage", async ({ user, params }) => {
  const [deleted] = await db
    .delete(reminders)
    .where(and(eq(reminders.id, idParam(params)), eq(reminders.userId, user.id)))
    .returning({ id: reminders.id });
  return deleted ? json({ ok: true }) : apiError("Reminder not found", 404);
});
