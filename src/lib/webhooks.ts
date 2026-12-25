import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLog, webhooks, type Webhook } from "@/db/schema";
import { background } from "@/lib/background";
import { guardedRequest } from "@/lib/ops/probe";
import { signPayload } from "@/lib/security";

export const WEBHOOK_EVENTS = [
  "incident.created",
  "incident.status_changed",
  "incident.resolved",
  "alert.firing",
  "alert.resolved",
  "change.status_changed",
  "runbook.published",
  "deployment.finished",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

const RETRY_DELAYS_MS = [0, 2_000, 10_000];

async function attempt(hook: Webhook, event: string, delivery: string, body: string) {
  try {
    // Same guard as the monitors: a webhook must not reach the metadata service either.
    const response = await guardedRequest(hook.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "OpsCraft-Webhook/2.0",
        "x-opscraft-event": event,
        "x-opscraft-delivery": delivery,
        "x-opscraft-signature": signPayload(hook.secret, body),
      },
      body,
      signal: AbortSignal.timeout(5000),
    });
    return { status: response.status, error: response.status >= 200 && response.status < 300 ? null : `receiver responded ${response.status}` };
  } catch (cause) {
    return { status: null, error: cause instanceof Error ? cause.message : "delivery failed" };
  }
}

/** One signed delivery. The outcome is stored on the webhook row either way. */
export async function deliverWebhook(hook: Webhook, event: WebhookEvent | "test", data: Record<string, unknown>, retry = false) {
  const delivery = randomUUID();
  const body = JSON.stringify({ event, delivery, sentAt: new Date().toISOString(), data });

  let result = await attempt(hook, event, delivery, body);
  for (const delay of retry ? RETRY_DELAYS_MS.slice(1) : []) {
    // A 4xx means the receiver understood and refused; repeating cannot help.
    const permanent = result.status !== null && result.status >= 400 && result.status < 500 && result.status !== 429;
    if (!result.error || permanent) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    result = await attempt(hook, event, delivery, body);
  }

  await db
    .update(webhooks)
    .set({ lastStatus: result.status, lastError: result.error, lastDeliveryAt: new Date() })
    .where(eq(webhooks.id, hook.id));
  if (result.error && event !== "test") {
    await db.insert(activityLog).values({
      actorName: "system",
      verb: "failed",
      entity: "webhook",
      entityId: hook.id,
      summary: `webhook “${hook.name}” failed for ${event}: ${result.error}`,
      meta: { status: result.status },
    });
  }
  return result;
}

/** Queues an event for every active subscriber and returns immediately. */
export function dispatchWebhooks(event: WebhookEvent, data: Record<string, unknown>) {
  background(`webhook ${event}`, async () => {
    const targets = await db.select().from(webhooks).where(eq(webhooks.active, true));
    await Promise.all(targets.filter((hook) => hook.events.includes(event)).map((hook) => deliverWebhook(hook, event, data, true)));
  });
}
