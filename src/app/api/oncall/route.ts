import { db } from "@/db";
import { oncallShifts } from "@/db/schema";
import { json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { listOncall } from "@/lib/queries";
import { oncallSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async () => {
  const data = await listOncall();
  return json(data);
});

export const POST = withWriter(async ({ user, request }) => {
  const input = await readBody(request, oncallSchema);
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (endsAt <= startsAt) return json({ error: "Shift end must be after the start" }, 422);

  const [created] = await db
    .insert(oncallShifts)
    .values({
      rotation: input.rotation,
      userId: input.userId,
      serviceId: input.serviceId ?? null,
      startsAt,
      endsAt,
    })
    .returning();

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "scheduled",
    entity: "oncall",
    entityId: created.id,
    summary: `scheduled an on-call shift (${created.rotation})`,
  });

  return json({ shift: created }, 201);
}, "oncall:manage");
