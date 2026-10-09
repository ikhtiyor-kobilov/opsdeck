import { sql } from "drizzle-orm";
import { db } from "@/db";
import { incidentUpdates, incidents } from "@/db/schema";
import { json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { listIncidents } from "@/lib/queries";
import { notifyRoles } from "@/lib/notifications";
import { getSettings } from "@/lib/settings";
import {
  incidentDeclaredMessage,
  sendTelegramMessage,
  sendTelegramToDefaultChat,
  telegramAudience,
} from "@/lib/telegram";
import { dispatchWebhooks } from "@/lib/webhooks";
import { incidentInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => {
  const params = new URL(request.url).searchParams;
  const data = await listIncidents({
    status: params.get("status") ?? undefined,
    severity: params.get("severity") ?? undefined,
    q: params.get("q") ?? undefined,
  });
  return json({ incidents: data });
});

export const POST = withWriter(async ({ user, request }) => {
  const input = await readBody(request, incidentInputSchema);

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(incidents)
      .values({
        ref: `TMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        title: input.title,
        summary: input.summary ?? null,
        severity: input.severity,
        status: input.status,
        serviceId: input.serviceId ?? null,
        commanderId: input.commanderId ?? user.id,
        runbookId: input.runbookId ?? null,
        impact: input.impact ?? null,
        detectedAt: input.detectedAt ? new Date(input.detectedAt) : new Date(),
      })
      .returning();

    const [{ ref }] = await tx
      .update(incidents)
      .set({ ref: sql`'INC-' || ${1000 + row.id}` })
      .where(sql`${incidents.id} = ${row.id}`)
      .returning({ ref: incidents.ref });

    await tx.insert(incidentUpdates).values({
      incidentId: row.id,
      authorId: user.id,
      authorName: user.name,
      status: input.status,
      body: input.summary
        ? `Incident declared. ${input.summary}`
        : "Incident declared and response started.",
    });

    return { ...row, ref };
  });

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "declared",
    entity: "incident",
    entityId: created.id,
    summary: `declared ${created.ref} (${created.severity.toUpperCase()}) — ${created.title}`,
    meta: { severity: created.severity },
  });

  const appSettings = await getSettings();
  const baseUrl = process.env.APP_URL ?? "http://localhost:3000";

  await notifyRoles(["admin", "editor", "viewer"], {
    kind: "incident",
    title: `${created.ref} · ${created.title}`,
    body: created.impact ?? created.summary ?? null,
    href: `/incidents/${created.id}`,
    icon: "incident",
  });

  if (appSettings.telegram.botToken && appSettings.telegram.alertOnDeclare) {
    const message = incidentDeclaredMessage({
      ref: created.ref,
      title: created.title,
      severity: created.severity,
      commander: user.name,
      impact: created.impact,
      url: `${baseUrl}/incidents/${created.id}`,
    });
    // default chat (channel/group) first, then every member who linked a chat
    await sendTelegramToDefaultChat(message).catch(() => undefined);
    const audience = await telegramAudience("incident").catch(() => []);
    await Promise.all(
      audience.map((member) =>
        sendTelegramMessage(member.chatId as string, message).catch(() => undefined),
      ),
    );
  }

  return json({ incident: created }, 201);
}, "incident:command");
