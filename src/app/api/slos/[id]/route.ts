import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sloBuckets, slos } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { syncAlert } from "@/lib/ops/alerts";
import { sloSchema } from "@/lib/ops/platform-validation";
import { backfill } from "@/lib/ops/slos";

export const dynamic = "force-dynamic";

const patchSchema = editOf(sloSchema);

export const PATCH = withPermission("monitor:manage", async ({ user, request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, patchSchema);
  const changed = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(slos).where(eq(slos.id, id)).for("update");
    if (!before) return null;
    const [slo] = await tx.update(slos).set({ ...input, updatedAt: new Date() }).where(eq(slos.id, id)).returning();
    // Another source counts other events. Adding them to the old ones would describe neither.
    const recount = slo!.monitorId !== before.monitorId || slo!.latencyMs !== before.latencyMs;
    if (recount) await tx.delete(sloBuckets).where(eq(sloBuckets.sloId, id));
    return { slo: slo!, recount };
  });
  if (!changed) return apiError("SLO not found", 404);
  if (changed.recount) await backfill(changed.slo);
  await audit(user, "updated", "slo", id, `updated SLO “${changed.slo.name}” (${changed.slo.target}%)`);
  return json({ slo: changed.slo });
});

export const DELETE = withPermission("monitor:manage", async ({ user, params }) => {
  const id = idParam(params);
  const [gone] = await db.delete(slos).where(eq(slos.id, id)).returning({ name: slos.name });
  if (!gone) return apiError("SLO not found", 404);
  await syncAlert("slo", id, null);
  await audit(user, "deleted", "slo", id, `removed SLO “${gone.name}”`);
  return json({ ok: true });
});
