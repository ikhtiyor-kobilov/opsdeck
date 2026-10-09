import { eq } from "drizzle-orm";
import { db } from "@/db";
import { incidentUpdates, incidents } from "@/db/schema";
import { apiError, json, readBody, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { updateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export const POST = withWriter(async ({ user, request, params }) => {
  const { id } = await params;
  const incidentId = Number(id);
  if (!Number.isInteger(incidentId)) return apiError("Invalid incident id", 400);

  const existing = await db.select().from(incidents).where(eq(incidents.id, incidentId)).limit(1);
  const incident = existing[0];
  if (!incident) return apiError("Incident not found", 404);

  const input = await readBody(request, updateSchema);

  const [created] = await db
    .insert(incidentUpdates)
    .values({
      incidentId,
      authorId: user.id,
      authorName: user.name,
      status: input.status ?? incident.status,
      body: input.body,
    })
    .returning();

  const statusChanged = input.status && input.status !== incident.status;

  if (statusChanged) {
    await db
      .update(incidents)
      .set({
        status: input.status,
        resolvedAt: input.status === "resolved" ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(incidents.id, incidentId));
  }

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "commented",
    entity: "incident",
    entityId: incidentId,
    summary: `posted an update on ${incident.ref}`,
    meta: statusChanged ? { to: input.status } : undefined,
  });

  return json({ update: created }, 201);
}, "incident:command");
