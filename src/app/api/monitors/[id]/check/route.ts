import { eq } from "drizzle-orm";
import { db } from "@/db";
import { monitors } from "@/db/schema";
import { apiError, idParam, json, withPermission } from "@/lib/api";
import { recordResult } from "@/lib/ops/monitors";
import { probe } from "@/lib/ops/probe";
import { hitRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** One check right now, counted like any other. */
export const POST = withPermission("alert:manage", async ({ params }) => {
  const id = idParam(params);
  const [monitor] = await db.select().from(monitors).where(eq(monitors.id, id));
  if (!monitor) return apiError("Monitor not found", 404);
  if (monitor.kind === "heartbeat") return apiError("A heartbeat is sent by the script itself", 422);
  if (!monitor.active) return apiError("This monitor is paused", 409);
  if (await hitRateLimit(`check:${id}`, 6, 60)) return apiError("Too many attempts. Try again in a minute.", 429);
  const result = await probe(monitor);
  await recordResult(monitor, result);
  return json({ result: { ok: result.ok, latencyMs: result.latencyMs, detail: result.detail } });
});
