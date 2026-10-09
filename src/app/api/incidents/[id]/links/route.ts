import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { incidentLinks, incidentUpdates, incidents } from "@/db/schema";
import { apiError, json, readBody, withWriter } from "@/lib/api";
import { incidentLinkSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const POST = withWriter(async ({ user, request, params }) => {
  const id = params.id as string;
  const incidentId = Number(id);
  if (!Number.isInteger(incidentId)) return apiError("Invalid incident id", 400);

  const { linkedIncidentId } = await readBody(request, incidentLinkSchema);
  if (linkedIncidentId === incidentId) {
    return apiError("An incident cannot be linked to itself", 400);
  }

  const [current, target] = await Promise.all([
    db.select().from(incidents).where(eq(incidents.id, incidentId)).limit(1),
    db.select().from(incidents).where(eq(incidents.id, linkedIncidentId)).limit(1),
  ]);
  if (!current[0]) return apiError("Incident not found", 404);
  if (!target[0]) return apiError("Linked incident not found", 404);

  const existing = await db
    .select()
    .from(incidentLinks)
    .where(
      or(
        and(eq(incidentLinks.incidentId, incidentId), eq(incidentLinks.linkedIncidentId, linkedIncidentId)),
        and(eq(incidentLinks.incidentId, linkedIncidentId), eq(incidentLinks.linkedIncidentId, incidentId)),
      ),
    )
    .limit(1);
  if (existing[0]) return apiError("These incidents are already linked", 409);

  const [link] = await db
    .insert(incidentLinks)
    .values({ incidentId, linkedIncidentId })
    .returning();

  await db.insert(incidentUpdates).values({
    incidentId,
    authorId: user.id,
    authorName: user.name,
    status: null,
    body: `Linked to ${target[0].ref}.`,
  });

  return json({ link }, 201);
}, "incident:command");
