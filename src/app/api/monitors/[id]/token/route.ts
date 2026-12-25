import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { monitors } from "@/db/schema";
import { apiError, idParam, json, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { baseUrl } from "@/lib/base-url";
import { newHeartbeat } from "@/lib/ops/monitors";

export const dynamic = "force-dynamic";

/** A new address for a heartbeat. The old one stops working at once. */
export const POST = withPermission("monitor:manage", async ({ user, params }) => {
  const { token, hash } = newHeartbeat();
  const [monitor] = await db.update(monitors).set({ heartbeatHash: hash }).where(and(eq(monitors.id, idParam(params)), eq(monitors.kind, "heartbeat"))).returning({ id: monitors.id, name: monitors.name });
  if (!monitor) return apiError("Monitor not found", 404);
  await audit(user, "updated", "monitor", monitor.id, `issued a new address for monitor “${monitor.name}”`);
  return json({ pingUrl: `${baseUrl()}/api/ping/${token}` });
});
