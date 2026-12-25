import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { escalationPolicies, onCallSchedules } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { scheduleSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

const patchSchema = editOf(scheduleSchema);

export const PATCH = withPermission("oncall:manage", async ({ user, request, params }) => {
  const input = await readBody(request, patchSchema);
  const [schedule] = await db.update(onCallSchedules).set({ ...input, updatedAt: new Date() }).where(eq(onCallSchedules.id, idParam(params))).returning();
  if (!schedule) return apiError("Schedule not found", 404);
  await audit(user, "updated", "schedule", schedule.id, `updated on-call schedule “${schedule.name}”`);
  return json({ schedule });
});

export const DELETE = withPermission("oncall:manage", async ({ user, params }) => {
  const id = idParam(params);
  // A policy that points at a deleted schedule would page nobody in particular.
  const [used] = await db.select({ name: escalationPolicies.name }).from(escalationPolicies).where(sql`${escalationPolicies.steps} @> ${JSON.stringify([{ target: `schedule:${id}` }])}::jsonb`).limit(1);
  if (used) return apiError("An escalation policy still uses this schedule", 409);
  const [gone] = await db.delete(onCallSchedules).where(eq(onCallSchedules.id, id)).returning();
  if (!gone) return apiError("Schedule not found", 404);
  await audit(user, "deleted", "schedule", id, `removed on-call schedule “${gone.name}”`);
  return json({ ok: true });
});
