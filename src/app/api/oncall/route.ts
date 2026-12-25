import { db } from "@/db";
import { onCallSchedules } from "@/db/schema";
import { json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { onCallNow } from "@/lib/ops/oncall-store";
import { scheduleSchema } from "@/lib/ops/platform-validation";
import { listMemberOptions } from "@/lib/ops/queries";

export const dynamic = "force-dynamic";

/** Who is on duty now, for a chat bot or a wallboard. */
export const GET = withAuth(async () => {
  const [rows, members] = await Promise.all([onCallNow(), listMemberOptions()]);
  const person = (userId?: number) => members.find((member) => member.id === userId) ?? null;
  return json({
    schedules: rows.map(({ schedule, current, next }) => ({
      id: schedule.id,
      name: schedule.name,
      timezone: schedule.timezone,
      onCall: current ? { id: current.userId, name: person(current.userId)?.name ?? null, until: current.end } : null,
      next: next ? { id: next.userId, name: person(next.userId)?.name ?? null, from: next.start } : null,
    })),
  });
});

export const POST = withPermission("oncall:manage", async ({ user, request }) => {
  const input = await readBody(request, scheduleSchema);
  const [schedule] = await db.insert(onCallSchedules).values(input).returning();
  await audit(user, "created", "schedule", schedule!.id, `created on-call schedule “${schedule!.name}”`);
  return json({ schedule }, 201);
});
