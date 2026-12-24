import { eq } from "drizzle-orm";
import { db } from "@/db";
import { incidentUpdates, incidents } from "@/db/schema";
import { apiError, idParam, json, readBody, withPermission } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { announceStatusChange } from "@/lib/incidents";
import { updateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const POST = withPermission("incident:command", async ({ user, request, params }) => {
  const incidentId = idParam(params);
  const input = await readBody(request, updateSchema);

  const result = await db.transaction(async (tx) => {
    const [incident] = await tx.select().from(incidents).where(eq(incidents.id, incidentId)).for("update").limit(1);
    if (!incident) return null;
    const status = input.status ?? incident.status;
    const [update] = await tx
      .insert(incidentUpdates)
      .values({ incidentId, authorId: user.id, authorName: user.name, status, body: input.body })
      .returning();
    const [updated] = await tx
      .update(incidents)
      .set({
        status,
        resolvedAt: status === incident.status ? incident.resolvedAt : status === "resolved" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(incidents.id, incidentId))
      .returning();
    return { update, updated: updated!, previous: incident.status };
  });
  if (!result) return apiError("Incident not found", 404);

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "commented",
    entity: "incident",
    entityId: incidentId,
    summary: `posted an update on ${result.updated.ref}`,
  });
  await announceStatusChange(result.updated, result.previous, user);

  return json({ update: result.update }, 201);
});
