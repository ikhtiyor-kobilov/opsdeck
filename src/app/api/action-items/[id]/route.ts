import { eq } from "drizzle-orm";
import { db } from "@/db";
import { actionItems } from "@/db/schema";
import { apiError, json, readBody, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const PATCH = withWriter(async ({ user, request, params }) => {
  const { id } = await params;
  const itemId = Number(id);
  if (!Number.isInteger(itemId)) return apiError("Invalid action item id", 400);

  const input = await readBody(
    request,
    z.object({
      done: z.boolean().optional(),
      title: z.string().min(3).max(200).optional(),
      owner: z.string().max(80).nullable().optional(),
      priority: z.enum(["low", "medium", "high"]).optional(),
    }),
  );

  const existing = await db.select().from(actionItems).where(eq(actionItems.id, itemId)).limit(1);
  if (!existing[0]) return apiError("Action item not found", 404);

  const [updated] = await db
    .update(actionItems)
    .set({
      done: input.done ?? existing[0].done,
      title: input.title ?? existing[0].title,
      owner: input.owner === undefined ? existing[0].owner : input.owner,
      priority: input.priority ?? existing[0].priority,
    })
    .where(eq(actionItems.id, itemId))
    .returning();

  if (input.done !== undefined && input.done !== existing[0].done) {
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: input.done ? "completed" : "reopened",
      entity: "action_item",
      entityId: itemId,
      summary: `${input.done ? "completed" : "reopened"} follow-up “${updated.title}”`,
    });
  }

  return json({ actionItem: updated });
});

export const DELETE = withWriter(async ({ user, params }) => {
  const { id } = await params;
  const itemId = Number(id);
  if (!Number.isInteger(itemId)) return apiError("Invalid action item id", 400);
  const [deleted] = await db.delete(actionItems).where(eq(actionItems.id, itemId)).returning();
  if (!deleted) return apiError("Action item not found", 404);
  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "removed",
    entity: "action_item",
    entityId: itemId,
    summary: `removed follow-up “${deleted.title}”`,
  });
  return json({ ok: true });
}, "content:delete");
