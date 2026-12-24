import { db } from "@/db";
import { reminders } from "@/db/schema";
import { json, readBody, withAuth, withPermission } from "@/lib/api";
import { listReminders } from "@/lib/queries";
import { sweepReminders } from "@/lib/scheduler";
import { reminderSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user }) => json(await listReminders(user.id)));

/** Reminders are personal, so unlike shared records they leave no trace in the audit log. */
export const POST = withPermission("reminder:manage", async ({ user, request }) => {
  const input = await readBody(request, reminderSchema);
  const [created] = await db
    .insert(reminders)
    .values({ ...input, notes: input.notes || null, incidentId: input.incidentId ?? null, dueAt: new Date(input.dueAt), userId: user.id })
    .returning();
  // If the time is already in the past, deliver it on the next sweep.
  if (created!.dueAt.getTime() <= Date.now()) void sweepReminders();
  return json({ reminder: created }, 201);
});
