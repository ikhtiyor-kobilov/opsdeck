import { eq } from "drizzle-orm";
import { db } from "@/db";
import { webhooks } from "@/db/schema";
import { apiError, json, withPermission } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { deliverWebhook } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

/** Send a synthetic test event so operators can verify receivers end to end. */
export const POST = withPermission("integrations:manage", async ({ user, params }) => {
  const { id } = await params;
  const webhookId = Number(id);
  if (!Number.isInteger(webhookId)) return apiError("Invalid webhook id", 400);

  const [hook] = await db.select().from(webhooks).where(eq(webhooks.id, webhookId)).limit(1);
  if (!hook) return apiError("Webhook not found", 404);
  const result = await deliverWebhook(hook, "test", {
    message: "OpsDeckBook webhook test delivery",
    triggeredBy: user.name,
  });

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "tested",
    entity: "webhook",
    entityId: webhookId,
    summary: `sent a test delivery to “${hook.name}”`,
  });

  if (result.error) return apiError(result.error, 502);
  return json({ ok: true, status: result.status });
});

export const DELETE = withPermission("integrations:manage", async ({ user, params }) => {
  const { id } = await params;
  const webhookId = Number(id);
  if (!Number.isInteger(webhookId)) return apiError("Invalid webhook id", 400);
  const [deleted] = await db.delete(webhooks).where(eq(webhooks.id, webhookId)).returning();
  if (!deleted) return apiError("Webhook not found", 404);
  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "removed",
    entity: "webhook",
    entityId: webhookId,
    summary: `removed webhook “${deleted.name}”`,
  });
  return json({ ok: true });
});
