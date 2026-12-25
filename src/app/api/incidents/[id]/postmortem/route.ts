import { eq } from "drizzle-orm";
import { db } from "@/db";
import { incidents, postmortems } from "@/db/schema";
import { apiError, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { postmortemSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

export const PUT = withPermission("postmortem:write", async ({ user, request, params }) => {
  const incidentId = idParam(params);
  const { rootCause, resolution, ...input } = await readBody(request, postmortemSchema);
  const outcome = await db.transaction(async (tx) => {
    const [incident] = await tx.select().from(incidents).where(eq(incidents.id, incidentId)).for("update");
    if (!incident) return { error: "Incident not found", status: 404 };
    const cause = rootCause === undefined ? incident.rootCause : rootCause.trim() || null;
    if (rootCause !== undefined || resolution !== undefined) {
      await tx.update(incidents).set({ rootCause: cause, ...(resolution === undefined ? {} : { resolution: resolution.trim() || null }), updatedAt: new Date() }).where(eq(incidents.id, incidentId));
    }
    if (input.status === "published") {
      if (incident.status !== "resolved") return { error: "Resolve the incident before publishing its postmortem", status: 409 };
      if (!cause) return { error: "Write the root cause before publishing", status: 422 };
    }
    const now = new Date();
    const published = input.status === "published" ? { publishedAt: now } : input.status === "draft" ? { publishedAt: null } : {};
    const [postmortem] = await tx
      .insert(postmortems)
      .values({ ...input, ...published, incidentId, authorId: user.id, authorName: user.name })
      .onConflictDoUpdate({ target: postmortems.incidentId, set: { ...input, ...published, updatedAt: now } })
      .returning();
    return { postmortem: postmortem!, ref: incident.ref };
  });
  if ("error" in outcome) return apiError(outcome.error!, outcome.status);
  await audit(user, "updated", "incident", incidentId, input.status === "published" ? `published the postmortem of ${outcome.ref}` : `edited the postmortem of ${outcome.ref}`);
  return json({ postmortem: outcome.postmortem });
});
