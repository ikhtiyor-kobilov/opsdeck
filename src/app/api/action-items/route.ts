import { db } from "@/db";
import { actionItems } from "@/db/schema";
import { json, readBody, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { actionItemSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const POST = withWriter(async ({ user, request }) => {
  const input = await readBody(request, actionItemSchema);
  const [created] = await db
    .insert(actionItems)
    .values({
      incidentId: input.incidentId,
      title: input.title,
      owner: input.owner ?? null,
      priority: input.priority,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
    })
    .returning();

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "added",
    entity: "action_item",
    entityId: created.id,
    summary: `added follow-up action “${created.title}”`,
  });

  return json({ actionItem: created }, 201);
});
