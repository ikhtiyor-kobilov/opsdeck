import { eq } from "drizzle-orm";
import { db } from "@/db";
import { monitors } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { syncAlert } from "@/lib/ops/alerts";
import { getMonitor, monitorHistory } from "@/lib/ops/monitors";
import { monitorProblem, monitorSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

const patchSchema = editOf(monitorSchema.omit({ kind: true }));

export const GET = withAuth(async ({ params }) => {
  const id = idParam(params);
  const monitor = await getMonitor(id);
  return monitor ? json({ monitor, ...(await monitorHistory(id, 24)) }) : apiError("Monitor not found", 404);
});

export const PATCH = withPermission("monitor:manage", async ({ user, request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, patchSchema);
  const result = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(monitors).where(eq(monitors.id, id)).for("update");
    if (!current) return { error: "Monitor not found", status: 404 };
    const next = { ...current, ...input };
    const problem = monitorProblem(next);
    if (problem) return { error: problem, status: 422 };
    // What was learned about the old address says nothing about the new one.
    const restarted = next.target !== current.target || (next.active && !current.active);
    const [monitor] = await tx
      .update(monitors)
      .set({ ...input, updatedAt: new Date(), ...(current.kind === "heartbeat" ? { target: "", failuresToAlert: 1 } : { nextCheckAt: new Date() }), ...(restarted ? { state: "pending" as const, streak: 0, stateSince: new Date(), lastCheckAt: null, lastError: null, certExpiresAt: null, certIssuer: null } : {}) })
      .where(eq(monitors.id, id))
      .returning();
    return { monitor: monitor!, clear: restarted || !monitor!.active };
  });
  if ("error" in result) return apiError(result.error!, result.status);
  if (result.clear) {
    await syncAlert("monitor", id, null);
    await syncAlert("certificate", id, null);
  }
  await audit(user, "updated", "monitor", id, `updated monitor “${result.monitor.name}”`);
  return json({ monitor: { id, name: result.monitor.name } });
});

export const DELETE = withPermission("monitor:manage", async ({ user, params }) => {
  const id = idParam(params);
  const [gone] = await db.delete(monitors).where(eq(monitors.id, id)).returning({ name: monitors.name });
  if (!gone) return apiError("Monitor not found", 404);
  await syncAlert("monitor", id, null);
  await syncAlert("certificate", id, null);
  await audit(user, "deleted", "monitor", id, `removed monitor “${gone.name}”`);
  return json({ ok: true });
});
