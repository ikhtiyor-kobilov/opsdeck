import { eq, getTableColumns, sql } from "drizzle-orm";
import { db } from "@/db";
import { changes, deployments, services } from "@/db/schema";
import { apiError, json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { listDeployments } from "@/lib/ops/deployments";
import { deploymentSchema } from "@/lib/ops/platform-validation";
import { dispatchWebhooks } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => {
  const query = new URL(request.url).searchParams;
  return json({ deployments: await listDeployments({ environment: query.get("environment") ?? undefined, service: query.get("service") ?? undefined }) });
});

/**
 * Reported by the pipeline. With `externalId` the same run can report twice, at
 * the start and at the end: the second call updates the first row.
 */
export const POST = withPermission("deployment:write", async ({ user, request }) => {
  const { service: wanted, change: ref, ...input } = await readBody(request, deploymentSchema);
  const [service] = await db.select({ id: services.id, name: services.name }).from(services).where(typeof wanted === "number" ? eq(services.id, wanted) : eq(services.slug, wanted.toLowerCase())).limit(1);
  if (!service) return apiError("Service not found", 404);
  const [change] = ref ? await db.select({ id: changes.id }).from(changes).where(eq(changes.ref, ref.toUpperCase())).limit(1) : [];
  if (ref && !change) return apiError("Change not found", 404);

  const now = new Date();
  const startedAt = input.startedAt ?? now;
  const finishedAt = input.status === "in_progress" ? null : (input.finishedAt ?? (startedAt > now ? startedAt : now));
  if (finishedAt && finishedAt < startedAt) return apiError("The window has to end after it starts", 422);
  const values = { ...input, serviceId: service.id, startedAt, finishedAt, actorName: user.name, changeId: change?.id ?? null };
  const [row] = await db
    .insert(deployments)
    .values(values)
    .onConflictDoUpdate({
      target: [deployments.serviceId, deployments.environment, deployments.externalId],
      set: {
        status: input.status,
        version: input.version,
        finishedAt,
        updatedAt: now,
        // The closing report usually carries less than the opening one, so nothing known is wiped.
        commitSha: sql`coalesce(excluded.commit_sha, ${deployments.commitSha})`,
        committedAt: sql`coalesce(excluded.committed_at, ${deployments.committedAt})`,
        url: sql`coalesce(excluded.url, ${deployments.url})`,
        note: sql`coalesce(excluded.note, ${deployments.note})`,
        changeId: sql`coalesce(excluded.change_id, ${deployments.changeId})`,
        unplanned: sql`excluded.unplanned or ${deployments.unplanned}`,
        ...(input.startedAt ? { startedAt } : {}),
      },
    })
    .returning({ ...getTableColumns(deployments), isNew: sql<boolean>`(xmax = 0)` });
  const { isNew, ...deployment } = row!;
  await audit(user, isNew ? "created" : "updated", "deployment", deployment.id, `deployed ${service.name} ${deployment.version} to ${deployment.environment} (${deployment.status})`);
  if (deployment.status !== "in_progress") dispatchWebhooks("deployment.finished", { id: deployment.id, service: service.name, version: deployment.version, environment: deployment.environment, status: deployment.status });
  return json({ deployment }, isNew ? 201 : 200);
});
