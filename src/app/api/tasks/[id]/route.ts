import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tasks } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { tellAssignee } from "@/lib/ops/tasks";
import { taskSchema } from "@/lib/ops/validation";
import { hasPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const patchSchema = editOf(taskSchema);

export const PATCH = withPermission("task:manage", async ({ user, request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, patchSchema);
  const [current] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!current) return apiError("Task not found", 404);

  const status = input.status ?? current.status;
  const [task] = await db
    .update(tasks)
    .set({
      ...input,
      completedAt: input.status === undefined ? undefined : input.status === "done" ? (current.completedAt ?? new Date()) : null,
      // A new deadline or a new assignee deserves a reminder of its own.
      ...(input.dueAt !== undefined || input.assigneeId !== undefined ? { dueNotifiedAt: null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(tasks.id, id))
    .returning();
  if (status !== current.status) await audit(user, status === "done" ? "completed" : "updated", "task", id, `moved task ${task!.ref} to ${status.replace("_", " ")}`);
  if (task!.assigneeId !== current.assigneeId) await tellAssignee(task!, user.id);
  return json({ task });
});

export const DELETE = withPermission("task:manage", async ({ user, params }) => {
  const id = idParam(params);
  const [current] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!current) return apiError("Task not found", 404);
  if (current.createdById !== user.id && !hasPermission(user.role, "content:delete")) return apiError("Only the author or an editor can delete this task", 403);
  await db.delete(tasks).where(eq(tasks.id, id));
  await audit(user, "deleted", "task", id, `deleted ${current.ref}: ${current.title}`);
  return json({ ok: true });
});
