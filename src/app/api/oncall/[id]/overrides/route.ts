import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { onCallOverrides, onCallSchedules, users } from "@/db/schema";
import { apiError, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { sweepHandoffs } from "@/lib/ops/oncall-store";
import { overrideSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

const MAX_DAYS = 60;

export const POST = withPermission("oncall:override", async ({ user, request, params }) => {
  const scheduleId = idParam(params);
  const input = await readBody(request, overrideSchema);
  if (input.endsAt <= input.startsAt) return apiError("The window has to end after it starts", 422);
  if (input.endsAt.getTime() - input.startsAt.getTime() > MAX_DAYS * 86_400_000) return apiError("An override may last 60 days at most", 422);
  if (input.endsAt < new Date()) return apiError("This time is already over", 422);
  const [[schedule], [person]] = await Promise.all([
    db.select().from(onCallSchedules).where(eq(onCallSchedules.id, scheduleId)),
    db.select({ name: users.name }).from(users).where(and(eq(users.id, input.userId), eq(users.active, true))),
  ]);
  if (!schedule) return apiError("Schedule not found", 404);
  if (!person) return apiError("One of the selected engineers no longer exists", 422);
  const [override] = await db.insert(onCallOverrides).values({ ...input, scheduleId, createdByName: user.name }).returning();
  await audit(user, "updated", "schedule", scheduleId, `put ${person.name} on call in “${schedule.name}”`);
  await sweepHandoffs();
  return json({ override }, 201);
});
