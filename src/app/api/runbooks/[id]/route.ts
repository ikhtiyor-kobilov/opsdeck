import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { runbookRevisions, runbooks } from "@/db/schema";
import { apiError, editOf, json, readBody, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { baseVersion } from "@/lib/knowledge/validation";
import { hasPermission } from "@/lib/rbac";
import { runbookEvent } from "@/lib/runbook-event";
import { runbookInputSchema } from "@/lib/validation";
import { dispatchWebhooks } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

export const PATCH = withWriter(async ({ user, request, params }) => {
  const { id } = await params;
  const runbookId = Number(id);
  if (!Number.isInteger(runbookId)) return apiError("Invalid runbook id", 400);

  const existing = await db.select().from(runbooks).where(eq(runbooks.id, runbookId)).limit(1);
  const current = existing[0];
  if (!current) return apiError("Runbook not found", 404);

  const { baseVersion: base, ...input } = await readBody(request, editOf(runbookInputSchema).extend(baseVersion.shape));
  const publishing = (input.status ?? current.status) === "published" && input.status !== undefined && input.status !== current.status;
  // Editing a live runbook changes what is published just as much.
  if ((publishing || current.status === "published") && !hasPermission(user.role, "runbook:publish")) {
    return apiError("Changing a published runbook needs the runbook:publish permission", 403);
  }
  const contentChanged =
    (input.body !== undefined && input.body !== current.body) ||
    (input.title !== undefined && input.title !== current.title);

  const [updated] = await db
    .update(runbooks)
    .set({
      title: input.title ?? current.title,
      summary: input.summary === undefined ? current.summary : input.summary,
      body: input.body ?? current.body,
      category: input.category ?? current.category,
      track: input.track === undefined ? current.track : input.track,
      tags: input.tags ?? current.tags,
      status: input.status ?? current.status,
      serviceId: input.serviceId === undefined ? current.serviceId : input.serviceId,
      estimatedMinutes: input.estimatedMinutes ?? current.estimatedMinutes,
      version: contentChanged ? current.version + 1 : current.version,
      updatedAt: new Date(),
    })
    .where(and(eq(runbooks.id, runbookId), eq(runbooks.version, base ?? current.version)))
    .returning();
  if (!updated) return apiError("Somebody saved this text while you were editing. Copy your changes and reload the page.", 409);

  if (contentChanged) {
    await db.insert(runbookRevisions).values({
      runbookId,
      version: updated.version,
      title: updated.title,
      summary: updated.summary,
      body: updated.body,
      note: input.revisionNote ?? "Updated content",
      editorId: user.id,
      editorName: user.name,
    });
  }

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: input.status && input.status !== current.status ? input.status : "updated",
    entity: "runbook",
    entityId: runbookId,
    summary: `updated runbook “${updated.title}”${contentChanged ? ` (v${updated.version})` : ""}`,
    meta: { from: current.status, to: updated.status },
  });

  if (publishing) dispatchWebhooks("runbook.published", runbookEvent(updated));
  return json({ runbook: updated });
});

export const DELETE = withWriter(async ({ user, params }) => {
  const { id } = await params;
  const runbookId = Number(id);
  if (!Number.isInteger(runbookId)) return apiError("Invalid runbook id", 400);
  const [deleted] = await db.delete(runbooks).where(eq(runbooks.id, runbookId)).returning();
  if (!deleted) return apiError("Runbook not found", 404);
  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "deleted",
    entity: "runbook",
    entityId: runbookId,
    summary: `deleted runbook “${deleted.title}”`,
  });
  return json({ ok: true });
}, "content:delete");
