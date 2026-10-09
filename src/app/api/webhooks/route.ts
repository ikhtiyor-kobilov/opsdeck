import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { webhooks } from "@/db/schema";
import { apiError, json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { newToken } from "@/lib/security";
import { WEBHOOK_EVENTS } from "@/lib/webhooks";
import { z } from "zod";

export const dynamic = "force-dynamic";

const webhookInput = z.object({
  name: z.string().min(2).max(80),
  url: z.string().url().refine((url) => /^https?:\/\//i.test(url), "http(s) URL required"),
  secret: z.string().min(16).max(200).optional(),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1),
  active: z.boolean().default(true),
});

export const GET = withAuth(async ({ user }) => {
  if (user.role !== "admin") return apiError("Admin role required", 403);
  const rows = await db.select().from(webhooks).orderBy(desc(webhooks.createdAt));
  return json({
    webhooks: rows.map((row) => ({
      ...row,
      secret: row.secret ? `${row.secret.slice(0, 4)}••••${row.secret.slice(-4)}` : null,
    })),
  });
});

export const POST = withWriter(async ({ user, request }) => {
  if (user.role !== "admin") return apiError("Admin role required", 403);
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
        secret: created.secret ? `${created.secret.slice(0, 4)}••••${created.secret.slice(-4)}` : null,
      },
    },
    201,
  );
});

export const PUT = withWriter(async ({ user, request }) => {
  if (user.role !== "admin") return apiError("Admin role required", 403);
  const input = await readBody(
    request,
    z.object({
      id: z.number().int().positive(),
      active: z.boolean().optional(),
      events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).optional(),
      name: z.string().min(2).max(80).optional(),
      url: z.string().url().optional(),
    }),
  );

  const existing = await db.select().from(webhooks).where(eq(webhooks.id, input.id)).limit(1);
  if (!existing[0]) return apiError("Webhook not found", 404);

  const [updated] = await db
    .update(webhooks)
    .set({
      name: input.name ?? existing[0].name,
      url: input.url ?? existing[0].url,
      events: input.events ?? existing[0].events,
      active: input.active ?? existing[0].active,
    })
    .where(eq(webhooks.id, input.id))
    .returning();

  return json({ webhook: { ...updated, secret: "hidden" } });
});
