import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { webhooks } from "@/db/schema";
import { apiError, json, readBody, withPermission } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { newToken } from "@/lib/security";
import { WEBHOOK_EVENTS } from "@/lib/webhooks";
import { z } from "zod";

export const dynamic = "force-dynamic";

const targetUrl = z.string().url().regex(/^https?:\/\//i, "Must be an http(s) link").max(500);

const webhookInput = z.object({
  name: z.string().min(2).max(80),
  url: targetUrl,
  secret: z.string().min(16).max(200).optional(),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1),
  active: z.boolean().default(true),
});

export const GET = withPermission("integrations:manage", async () => {
  const rows = await db.select().from(webhooks).orderBy(desc(webhooks.createdAt));
  return json({
    webhooks: rows.map((row) => ({
      ...row,
      secret: row.secret ? `${row.secret.slice(0, 4)}••••${row.secret.slice(-4)}` : null,
    })),
  });
});

export const POST = withPermission("integrations:manage", async ({ user, request }) => {
  const input = await readBody(request, webhookInput);

  const [created] = await db
    .insert(webhooks)
    .values({
      name: input.name,
      url: input.url,
      secret: input.secret ?? newToken(24),
      events: input.events,
      active: input.active,
      createdBy: user.id,
    })
    .returning();

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "created",
    entity: "webhook",
    entityId: created.id,
    summary: `registered webhook “${created.name}” (${created.events.join(", ")})`,
  });

  return json(
    {
      webhook: {
        ...created,
        // Shown once: the receiver needs it to verify signatures, and every
        // later read returns a mask.
        secret: created.secret,
      },
    },
    201,
  );
});

export const PUT = withPermission("integrations:manage", async ({ user, request }) => {
  const input = await readBody(
    request,
    z.object({
      id: z.number().int().positive(),
      active: z.boolean().optional(),
      events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).optional(),
      name: z.string().min(2).max(80).optional(),
      url: targetUrl.optional(),
    }),
  );

  if (Object.keys(input).length === 1) return apiError("Nothing to update", 422);
  const existing = await db.select().from(webhooks).where(eq(webhooks.id, input.id)).limit(1);
  if (!existing[0]) return apiError("Webhook not found", 404);

  const [updated] = await db
    .update(webhooks)
    .set({
      // Only what was sent: writing the rest back would undo what somebody else has just saved.
      name: input.name,
      url: input.url,
      events: input.events,
      active: input.active,
    })
    .where(eq(webhooks.id, input.id))
    .returning();

  await logActivity({ actorId: user.id, actorName: user.name, verb: "updated", entity: "webhook", entityId: updated.id, summary: `updated webhook “${updated.name}”` });
  return json({ webhook: { ...updated, secret: null } });
});
