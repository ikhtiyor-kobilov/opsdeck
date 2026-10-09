import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { incidentLinks } from "@/db/schema";
import { apiError, json, withWriter } from "@/lib/api";

export const dynamic = "force-dynamic";

export const DELETE = withWriter(async ({ params }) => {
  const incidentId = Number(params.id as string);
  const linkId = Number(params.linkId as string);
  if (!Number.isInteger(incidentId) || !Number.isInteger(linkId)) {
    return apiError("Invalid id", 400);
  }

  const [deleted] = await db
    .delete(incidentLinks)
    .where(
      and(
        eq(incidentLinks.id, linkId),
        or(eq(incidentLinks.incidentId, incidentId), eq(incidentLinks.linkedIncidentId, incidentId)),
      ),
    )
    .returning();
  if (!deleted) return apiError("Link not found", 404);

  return json({ ok: true });
}, "incident:command");
