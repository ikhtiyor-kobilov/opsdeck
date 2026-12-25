import { db } from "@/db";
import { monitors } from "@/db/schema";
import { apiError, json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { baseUrl } from "@/lib/base-url";
import { listMonitors, newHeartbeat } from "@/lib/ops/monitors";
import { monitorProblem, monitorSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async () => json({ monitors: await listMonitors() }));

export const POST = withPermission("monitor:manage", async ({ user, request }) => {
  const input = await readBody(request, monitorSchema);
  const problem = monitorProblem(input);
  if (problem) return apiError(problem, 422);
  const heartbeat = input.kind === "heartbeat" ? newHeartbeat() : null;
  const [created] = await db
    .insert(monitors)
    .values({ ...input, ...(heartbeat ? { target: "", failuresToAlert: 1 } : {}), heartbeatHash: heartbeat?.hash ?? null, createdByName: user.name })
    .returning({ id: monitors.id, name: monitors.name, kind: monitors.kind });
  await audit(user, "created", "monitor", created!.id, `created monitor “${created!.name}”`);
  return json({ monitor: created, pingUrl: heartbeat ? `${baseUrl()}/api/ping/${heartbeat.token}` : null }, 201);
});
