import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLog, webhooks } from "@/db/schema";
import { signPayload } from "@/lib/security";

export const WEBHOOK_EVENTS = [
  "incident.created",
  "incident.status_changed",
  "incident.resolved",
  "runbook.published",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export type WebhookPayload = {
  event: WebhookEvent;
  delivery: string;
  sentAt: string;
  data: Record<string, unknown>;
};

/**
 * Fire-and-forget outbound webhook delivery with an HMAC-SHA256 signature so
 * receivers can authenticate the call. Failures never break the request that
 * triggered them; the outcome is recorded on the webhook row.
 */
export async function dispatchWebhooks(event: WebhookEvent, data: Record<string, unknown>) {
  const targets = await db.select().from(webhooks).where(eq(webhooks.active, true));
  const matched = targets.filter((hook) => hook.events.includes(event));
  if (matched.length === 0) return;

  await Promise.all(
    matched.map(async (hook) => {
      const payload: WebhookPayload = {
        event,
        delivery: randomUUID(),
        sentAt: new Date().toISOString(),
        data,
      };
      const body = JSON.stringify(payload);
      let status: number | null = null;
      let error: string | null = null;

      try {
        const response = await fetch(hook.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "user-agent": "OpsDeckBook-Webhook/1.0",
            "x-opsdeck-event": event,
            "x-opsdeck-delivery": payload.delivery,
            "x-opsdeck-signature": signPayload(hook.secret, body),
          },
          body,
          signal: AbortSignal.timeout(4000),
        });
        status = response.status;
        if (!response.ok) error = `receiver responded ${response.status}`;
      } catch (cause) {
        error = cause instanceof Error ? cause.message : "delivery failed";
      }

      await db
        .update(webhooks)
        .set({ lastStatus: status, lastError: error, lastDeliveryAt: new Date() })
        .where(eq(webhooks.id, hook.id));

      if (error) {
        await db.insert(activityLog).values({
          actorName: "system",
          verb: "delivered",
          entity: "webhook",
          entityId: hook.id,
          summary: `webhook “${hook.name}” failed for ${event}: ${error}`,
          meta: { status },
        });
      }
    }),
  );
}
