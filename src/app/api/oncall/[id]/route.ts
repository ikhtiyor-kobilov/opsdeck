import { eq } from "drizzle-orm";
import { db } from "@/db";
import { oncallShifts } from "@/db/schema";
import { apiError, json, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const DELETE = withWriter(async ({ user, params }) => {
  const { id } = await params;
  const shiftId = Number(id);
  if (!Number.isInteger(shiftId)) return apiError("Invalid shift id", 400);
  const [deleted] = await db.delete(oncallShifts).where(eq(oncallShifts.id, shiftId)).returning();
  if (!deleted) return apiError("Shift not found", 404);
  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "removed",
    entity: "oncall",
    entityId: shiftId,
    summary: "removed an on-call shift",
  });
  return json({ ok: true });
}, "oncall:manage");
