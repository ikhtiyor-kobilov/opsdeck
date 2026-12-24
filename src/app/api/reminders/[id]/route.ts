import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { reminders } from "@/db/schema";
import { apiError, idParam, json, readBody, withPermission } from "@/lib/api";
import { sweepReminders } from "@/lib/scheduler";
import { reminderPatchSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const PATCH = withPermission("reminder:manage", async ({ user, request, params }) => {
  const mine = and(eq(reminders.id, idParam(params)), eq(reminders.userId, user.id));
  const input = await readBody(request, reminderPatchSchema);
  if (Object.keys(input).length === 0) return apiError("Nothing to update", 422);
  const { done, snoozeMinutes, dueAt, title, notes } = input;
  const [current] = await db.select().from(reminders).where(mine).limit(1);
  if (!current) return apiError("Reminder not found", 404);

  const [updated] = await db
    .update(reminders)
    .set({
      // Only what was sent: writing the rest back would undo what somebody else has just saved.
      title,
      notes: notes === "" ? null : notes,
      doneAt: done === undefined ? undefined : done ? new Date() : null,
      dueAt: dueAt ? new Date(dueAt) : undefined,
      snoozedUntil: snoozeMinutes ? new Date(Date.now() + snoozeMinutes * 60_000) : dueAt ? null : undefined,
      // A new time means it has to ring again.
      notifiedAt: snoozeMinutes || dueAt ? null : undefined,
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
