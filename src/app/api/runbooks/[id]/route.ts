import { eq } from "drizzle-orm";
import { db } from "@/db";
import { runbookRevisions, runbooks } from "@/db/schema";
import { apiError, json, readBody, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { runbookInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export const PATCH = withWriter(async ({ user, request, params }) => {
  const { id } = await params;
  const runbookId = Number(id);
  if (!Number.isInteger(runbookId)) return apiError("Invalid runbook id", 400);

  const existing = await db.select().from(runbooks).where(eq(runbooks.id, runbookId)).limit(1);
  const current = existing[0];
  if (!current) return apiError("Runbook not found", 404);

  const input = await readBody(request, runbookInputSchema.partial());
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
      tags: input.tags ?? current.tags,
      status: input.status ?? current.status,
      serviceId: input.serviceId === undefined ? current.serviceId : input.serviceId,
      estimatedMinutes: input.estimatedMinutes ?? current.estimatedMinutes,
      version: contentChanged ? current.version + 1 : current.version,
      updatedAt: new Date(),
    })
    .where(eq(runbooks.id, runbookId))
    .returning();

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
