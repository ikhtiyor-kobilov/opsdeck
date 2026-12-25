import { eq } from "drizzle-orm";
import { db } from "@/db";
import { slos } from "@/db/schema";
import { apiError, idParam, json, readBody, withPermission } from "@/lib/api";
import { sloEventsSchema } from "@/lib/ops/platform-validation";
import { addEvents } from "@/lib/ops/slos";

export const dynamic = "force-dynamic";

const MAX_AGE_MS = 3 * 86_400_000;

/** Good and total requests of a period, sent by whatever measures the real traffic. */
export const POST = withPermission("monitor:manage", async ({ request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, sloEventsSchema);
  const at = input.at ?? new Date();
  const age = Date.now() - at.getTime();
  if (age > MAX_AGE_MS || age < -60_000) return apiError("Events must be from the last three days", 422);
  const [slo] = await db.select({ monitorId: slos.monitorId }).from(slos).where(eq(slos.id, id));
  if (!slo) return apiError("SLO not found", 404);
  if (slo.monitorId !== null) return apiError("This SLO is counted from a monitor", 409);
  await addEvents(id, at, input);
  return json({ ok: true }, 202);
});
