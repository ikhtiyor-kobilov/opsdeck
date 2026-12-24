import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { incidentUpdates, incidents, services, users, type Incident } from "@/db/schema";
import { logActivity } from "@/lib/auth";
import { background } from "@/lib/background";
import { baseUrl } from "@/lib/base-url";
import { notifyRoles } from "@/lib/notifications";
import { getSettings } from "@/lib/settings";
import { broadcastTelegram, incidentDeclaredMessage, incidentResolvedMessage } from "@/lib/telegram";
import { durationBetween } from "@/lib/utils";
import { dispatchWebhooks } from "@/lib/webhooks";

/** Who did it. `id: null` is the system itself (alert automation, sweeps). */
export type Actor = { id: number | null; name: string };

const EVERYONE = ["admin", "editor", "operator", "viewer"] as const;

function webhookData(incident: Incident) {
  return {
    id: incident.id,
    ref: incident.ref,
    title: incident.title,
    severity: incident.severity,
    status: incident.status,
    serviceId: incident.serviceId,
    detectedAt: incident.detectedAt,
    resolvedAt: incident.resolvedAt,
    url: `${baseUrl()}/incidents/${incident.id}`,
  };
}

export type DeclareInput = {
  title: string;
  summary?: string | null;
  severity: Incident["severity"];
  status?: Incident["status"];
  serviceId?: number | null;
  commanderId?: number | null;
  runbookId?: number | null;
  impact?: string | null;
  detectedAt?: Date | null;
};

/** Creates the incident and tells everyone: in-app, Telegram and webhooks. */
export async function declareIncident(input: DeclareInput, actor: Actor): Promise<Incident> {
  const status = input.status ?? "open";
  const created = await db.transaction(async (tx) => {
    // The reference embeds the id, so the id is drawn from the sequence first.
    const next = await tx.execute<{ id: number }>(sql`select nextval(pg_get_serial_sequence('incidents', 'id'))::int as id`);
    const id = Number(next.rows[0]!.id);
    const [row] = await tx
      .insert(incidents)
      .values({
        id,
        ref: `INC-${1000 + id}`,
        title: input.title,
        summary: input.summary ?? null,
        severity: input.severity,
        status,
        serviceId: input.serviceId ?? null,
        commanderId: input.commanderId ?? actor.id,
        runbookId: input.runbookId ?? null,
        impact: input.impact ?? null,
        detectedAt: input.detectedAt ?? new Date(),
        resolvedAt: status === "resolved" ? new Date() : null,
      })
      .returning();
    await tx.insert(incidentUpdates).values({
      incidentId: id,
      authorId: actor.id,
      authorName: actor.name,
      status,
      body: input.summary ? `Incident declared. ${input.summary}` : "Incident declared and response started.",
    });
    return row!;
  });

  await logActivity({
    actorId: actor.id,
    actorName: actor.name,
    verb: "declared",
    entity: "incident",
    entityId: created.id,
    summary: `declared ${created.ref} (${created.severity.toUpperCase()}): ${created.title}`,
    meta: { severity: created.severity },
  });
  await notifyRoles([...EVERYONE], {
    kind: "incident",
    title: `${created.ref}: ${created.title}`,
    body: created.impact ?? created.summary,
    href: `/incidents/${created.id}`,
    icon: "incident",
  });
  dispatchWebhooks("incident.created", webhookData(created));

  background("incident telegram", async () => {
    const { telegram } = await getSettings();
    if (!telegram.botToken || !telegram.alertOnDeclare) return;
    const [context] = await db
      .select({ service: services.name, commander: users.name })
      .from(incidents)
      .leftJoin(services, eq(services.id, incidents.serviceId))
      .leftJoin(users, eq(users.id, incidents.commanderId))
      .where(eq(incidents.id, created.id));
    await broadcastTelegram("incidents", (say) =>
      incidentDeclaredMessage(say, {
        ref: created.ref,
        title: created.title,
        severity: created.severity,
        commander: context?.commander ?? actor.name,
        service: context?.service,
        impact: created.impact,
        url: `${baseUrl()}/incidents/${created.id}`,
      }),
    );
  });

  return created;
}

/**
 * Side effects of a status change. Every path that moves an incident (status
 * buttons, a timeline update, alert automation) goes through here, so none of
 * them can forget a channel.
 */
export async function announceStatusChange(incident: Incident, previous: Incident["status"], actor: Actor) {
  if (incident.status === previous) return;
  await notifyRoles([...EVERYONE], (t) => ({
    kind: "incident",
    title: `${incident.ref}: ${t(`status.${incident.status}`)}`,
    body: incident.title,
    href: `/incidents/${incident.id}`,
    icon: "incident",
  }));
  await logActivity({
    actorId: actor.id,
    actorName: actor.name,
    verb: incident.status === "resolved" ? "resolved" : "updated",
    entity: "incident",
    entityId: incident.id,
    summary: `moved ${incident.ref} to ${incident.status}`,
    meta: { from: previous, to: incident.status, severity: incident.severity },
  });
  dispatchWebhooks("incident.status_changed", { ...webhookData(incident), previousStatus: previous });

  if (incident.status !== "resolved") return;
  dispatchWebhooks("incident.resolved", webhookData(incident));
  background("incident telegram", async () => {
    const { telegram } = await getSettings();
    if (!telegram.botToken || !telegram.alertOnResolve) return;
    await broadcastTelegram("incidents", (say) =>
      incidentResolvedMessage(say, {
        ref: incident.ref,
        title: incident.title,
        duration: durationBetween(incident.detectedAt, incident.resolvedAt ?? new Date()),
        url: `${baseUrl()}/incidents/${incident.id}`,
      }),
    );
  });
}
