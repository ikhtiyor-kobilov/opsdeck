import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { onCallOverrides, onCallSchedules } from "@/db/schema";
import { apiError, idParam, json, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { sweepHandoffs } from "@/lib/ops/oncall-store";

export const dynamic = "force-dynamic";

export const DELETE = withPermission("oncall:override", async ({ user, params }) => {
  const scheduleId = idParam(params);
  const [gone] = await db.delete(onCallOverrides).where(and(eq(onCallOverrides.id, idParam(params, "overrideId")), eq(onCallOverrides.scheduleId, scheduleId))).returning();
  if (!gone) return apiError("Override not found", 404);
  const [schedule] = await db.select({ name: onCallSchedules.name }).from(onCallSchedules).where(eq(onCallSchedules.id, scheduleId));
  await audit(user, "updated", "schedule", scheduleId, `removed an override from “${schedule?.name ?? scheduleId}”`);
  await sweepHandoffs();
  return json({ ok: true });
});
