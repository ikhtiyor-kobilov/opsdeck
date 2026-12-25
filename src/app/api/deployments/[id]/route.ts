import { eq } from "drizzle-orm";
import { db } from "@/db";
import { deployments, incidentUpdates, incidents } from "@/db/schema";
import { apiError, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { deploymentPatchSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

/** What is only known afterwards: it was rolled back, it caused an incident, it was a hotfix. */
export const PATCH = withPermission("deployment:write", async ({ user, request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, deploymentPatchSchema);
  const [before] = await db.select().from(deployments).where(eq(deployments.id, id));
  if (!before) return apiError("Deployment not found", 404);
  const finished = input.status && input.status !== "in_progress" && !before.finishedAt ? { finishedAt: new Date() } : {};
  const [deployment] = await db.update(deployments).set({ ...input, ...finished, updatedAt: new Date() }).where(eq(deployments.id, id)).returning();
  if (input.incidentId && input.incidentId !== before.incidentId) {
    const [incident] = await db.select({ ref: incidents.ref }).from(incidents).where(eq(incidents.id, input.incidentId));
    await db.insert(incidentUpdates).values({ incidentId: input.incidentId, authorId: user.id, authorName: user.name, status: null, body: `Marked deployment ${deployment!.version} as the cause.` });
    await audit(user, "updated", "deployment", id, `marked deployment ${deployment!.version} as the cause of ${incident?.ref ?? input.incidentId}`);
  } else await audit(user, "updated", "deployment", id, `updated deployment ${deployment!.version}`);
  return json({ deployment });
});

export const DELETE = withPermission("content:delete", async ({ user, params }) => {
  const id = idParam(params);
  const [gone] = await db.delete(deployments).where(eq(deployments.id, id)).returning({ version: deployments.version });
  if (!gone) return apiError("Deployment not found", 404);
  await audit(user, "deleted", "deployment", id, `removed deployment ${gone.version}`);
  return json({ ok: true });
});
