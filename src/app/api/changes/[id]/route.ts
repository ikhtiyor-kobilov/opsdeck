import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { changes } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { moveChange } from "@/lib/ops/change-flow";
import { isEditable } from "@/lib/ops/changes";
import { getChange } from "@/lib/ops/queries";
import { changeActionSchema, changeSchema } from "@/lib/ops/validation";
import { hasPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const patchSchema = editOf(changeSchema);

export const GET = withAuth(async ({ params }) => {
  const change = await getChange(idParam(params));
  return change ? json(change) : apiError("Change not found", 404);
});

/** Workflow step: submit, approve, start and so on. */
export const POST = withAuth(async ({ user, request, params }) => {
  const id = idParam(params);
  const { action, note, seen } = await readBody(request, changeActionSchema);
  return json({ change: await moveChange(id, action, note ?? null, user, seen) });
});

export const PATCH = withPermission("change:request", async ({ user, request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, patchSchema);
  const [current] = await db.select().from(changes).where(eq(changes.id, id)).limit(1);
  if (!current) return apiError("Change not found", 404);
  if (!isEditable(current.status)) return apiError("An approved change can no longer be edited. Cancel it and draft a new one.", 409);
  if (current.requesterId !== user.id && !hasPermission(user.role, "change:approve")) return apiError("Only the requester can edit this change", 403);
  if ((input.plannedEnd ?? current.plannedEnd) <= (input.plannedStart ?? current.plannedStart)) return apiError("The window has to end after it starts", 422);
  // Whoever approves must see what they approve: editing sends it back to draft.
  const [change] = await db.update(changes).set({ ...input, status: "draft", editorIds: sql`array_append(array_remove(${changes.editorIds}, ${user.id}), ${user.id})`, updatedAt: new Date() }).where(and(eq(changes.id, id), eq(changes.status, current.status))).returning();
  if (!change) return apiError("Somebody has just updated this change. Reload the page.", 409);
  await audit(user, "updated", "change", id, `edited ${change.ref}`);
  return json({ change });
});

export const DELETE = withPermission("change:request", async ({ user, params }) => {
  const id = idParam(params);
  const [current] = await db.select().from(changes).where(eq(changes.id, id)).limit(1);
  if (!current) return apiError("Change not found", 404);
  if (current.status !== "draft") return apiError("Only drafts can be deleted. Cancel the change instead.", 409);
  if (current.requesterId !== user.id && !hasPermission(user.role, "content:delete")) return apiError("Only the requester can delete this draft", 403);
  await db.delete(changes).where(eq(changes.id, id));
  await audit(user, "deleted", "change", id, `deleted draft ${current.ref}: ${current.title}`);
  return json({ ok: true });
});
