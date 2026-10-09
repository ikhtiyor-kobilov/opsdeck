import { eq } from "drizzle-orm";
import { db } from "@/db";
import { webhooks } from "@/db/schema";
import { apiError, json, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { WEBHOOK_EVENTS, dispatchWebhooks } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Send a synthetic test event so operators can verify receivers end to end. */
export const POST = withWriter(async ({ user, params }) => {
  if (user.role !== "admin") return apiError("Admin role required", 403);
  const { id } = await params;
  const webhookId = Number(id);
  if (!Number.isInteger(webhookId)) return apiError("Invalid webhook id", 400);

  await dispatchWebhooks("runbook.published", {
    test: true,
    message: "OpsDeckBook webhook test delivery",
    triggeredBy: user.name,
    availableEvents: WEBHOOK_EVENTS,
  });

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "tested",
    entity: "webhook",
    entityId: webhookId,
    summary: "sent a test webhook delivery",
  });

  return json({ ok: true });
});

export const DELETE = withWriter(async ({ user, params }) => {
  if (user.role !== "admin") return apiError("Admin role required", 403);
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
