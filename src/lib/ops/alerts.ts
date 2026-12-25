import type { OwnSource } from "@/lib/ops/options";
import { and, eq, inArray, isNull, lte, gte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { alerts, changes, incidentUpdates, incidents, services, type Alert, type AlertIntegration } from "@/db/schema";
import { logActivity } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { declareIncident, type Actor } from "@/lib/incidents";
import type { NormalizedAlert } from "@/lib/ops/alert-payloads";
import { resolveAlerts } from "@/lib/ops/alert-state";
import { loadRouting, runEscalations } from "@/lib/ops/paging";
import { dispatchWebhooks } from "@/lib/webhooks";

const SYSTEM: Actor = { id: null, name: "system" };

function webhookData(alert: Alert) {
  return {
    id: alert.id,
    title: alert.title,
    severity: alert.severity,
    status: alert.status,
    source: alert.source,
    labels: alert.labels,
    serviceId: alert.serviceId,
    url: `${baseUrl()}/alerts?focus=${alert.id}`,
  };
}

/** The change whose open maintenance window covers this service right now, if any. */
async function coveringChange(serviceId: number | null): Promise<number | null> {
  if (serviceId === null) return null;
  const now = new Date();
  const [row] = await db
    .select({ id: changes.id })
    .from(changes)
    .where(
      and(
        eq(changes.suppressAlerts, true),
        sql`${serviceId} = any(${changes.serviceIds})`,
        or(
          eq(changes.status, "in_progress"),
          and(eq(changes.status, "approved"), lte(changes.plannedStart, now), gte(changes.plannedEnd, now)),
        ),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

async function matchService(labels: Record<string, string>, fallbackServiceId: number | null) {
  const name = (labels.service ?? labels.service_name)?.toLowerCase();
  if (!name) return fallbackServiceId;
  const [service] = await db
    .select({ id: services.id })
    .from(services)
    .where(or(eq(sql`lower(${services.slug})`, name), eq(sql`lower(${services.name})`, name)))
    .limit(1);
  return service?.id ?? fallbackServiceId;
}

type RaiseInput = Omit<NormalizedAlert, "status" | "startsAt"> & {
  source: string;
  startsAt?: Date | null;
  integrationId?: number | null;
  serviceId?: number | null;
};

/**
 * Records a firing alert. The partial unique index on live fingerprints makes
 * this an upsert: a repeat only bumps `occurrences`, it never adds a row.
 */
export async function raiseAlert(input: RaiseInput): Promise<{ alert: Alert; isNew: boolean }> {
  const serviceId = await matchService(input.labels, input.serviceId ?? null);
  const changeId = await coveringChange(serviceId);
  const now = new Date();
  const [row] = await db
    .insert(alerts)
    .values({
      integrationId: input.integrationId ?? null,
      source: input.source,
      fingerprint: input.fingerprint,
      title: input.title,
      description: input.description,
      severity: input.severity,
      status: changeId ? "suppressed" : "firing",
      labels: input.labels,
      serviceId,
      changeId,
      startsAt: input.startsAt ?? now,
      firingSince: now,
    })
    .onConflictDoUpdate({
      target: alerts.fingerprint,
      targetWhere: sql`status <> 'resolved'`,
      set: {
        occurrences: sql`${alerts.occurrences} + 1`,
        lastReceivedAt: now,
        title: input.title,
        description: input.description,
        severity: input.severity,
        labels: input.labels,
      },
    })
    .returning();
  // A fresh row still has the defaults the upsert branch would have changed.
  const isNew = row!.occurrences === 1;
  return { alert: row!, isNew };
}

/** Escalation, webhooks and optional incident for alerts that have just appeared. */
export async function announceNewAlerts(created: Alert[], integration?: AlertIntegration) {
  const firing = created.filter((alert) => alert.status === "firing");
  if (firing.length === 0) return;
  for (const alert of firing) dispatchWebhooks("alert.firing", webhookData(alert));
  if (integration?.autoIncident) {
    for (const alert of firing.filter((a) => a.severity === "critical")) {
      await linkToIncident(alert, SYSTEM, { severity: integration.autoIncidentSeverity, reuseOpen: true });
    }
  }
  await runEscalations(firing.map((alert) => alert.id));
}

/**
 * Attaches an alert to an incident, declaring one when needed. With
 * `reuseOpen`, an incident already open for the same service absorbs the
 * alert: one outage that trips forty alerts must not open forty incidents.
 */
export async function linkToIncident(
  alert: Alert,
  actor: Actor,
  options: { severity: "sev1" | "sev2" | "sev3" | "sev4"; reuseOpen: boolean },
): Promise<number> {
  if (alert.incidentId) return alert.incidentId;
  let incidentId: number | null = null;
  if (options.reuseOpen && alert.serviceId !== null) {
    const [open] = await db
      .select({ id: incidents.id })
      .from(incidents)
      .where(and(eq(incidents.serviceId, alert.serviceId), ne(incidents.status, "resolved")))
      .orderBy(incidents.detectedAt)
      .limit(1);
    incidentId = open?.id ?? null;
  }
  if (incidentId === null) {
    const incident = await declareIncident(
      { title: alert.title, summary: alert.description, severity: options.severity, serviceId: alert.serviceId, detectedAt: alert.startsAt },
      actor,
    );
    incidentId = incident.id;
  } else {
    await db.insert(incidentUpdates).values({
      incidentId,
      authorId: actor.id,
      authorName: actor.name,
      status: null,
      body: `Alert attached: ${alert.title}`,
    });
  }
  await db.update(alerts).set({ incidentId }).where(eq(alerts.id, alert.id));
  return incidentId;
}

/** Entry point for `POST /api/ingest`. */
export async function ingestAlerts(integration: AlertIntegration, incoming: NormalizedAlert[]) {
  const scoped = (fingerprint: string) => `${integration.id}:${fingerprint}`;
  const created: Alert[] = [];
  let repeated = 0;
  for (const item of incoming.filter((a) => a.status === "firing")) {
    const { alert, isNew } = await raiseAlert({
      ...item,
      fingerprint: scoped(item.fingerprint),
      source: integration.name,
      integrationId: integration.id,
      serviceId: integration.serviceId,
    });
    if (isNew) created.push(alert);
    else repeated += 1;
  }

  const clearedPrints = incoming.filter((a) => a.status === "resolved").map((a) => scoped(a.fingerprint));
  const resolved = await clearFingerprints(clearedPrints);
  await announceNewAlerts(created, integration);
  return { created: created.length, repeated, resolved: resolved.length };
}

export async function clearFingerprints(fingerprints: string[]): Promise<Alert[]> {
  if (fingerprints.length === 0) return [];
  const live = await db
    .select({ id: alerts.id })
    .from(alerts)
    .where(and(inArray(alerts.fingerprint, fingerprints), ne(alerts.status, "resolved")));
  const resolved = await resolveAlerts(live.map((a) => a.id), null);
  for (const alert of resolved) dispatchWebhooks("alert.resolved", webhookData(alert));
  return resolved;
}

type OwnAlert = { title: string; description: string | null; severity: Alert["severity"]; serviceId: number | null; labels?: Record<string, string> };

/**
 * Brings the alert of something the console watches itself in line with what is
 * true now. Safe to call again and again: it only writes when something differs.
 * If a person closes the alert while the problem persists, it comes back.
 */
export async function syncAlert(source: OwnSource, key: number | string, wanted: OwnAlert | null) {
  const fingerprint = `${source}:${key}`;
  const [live] = await db.select({ title: alerts.title, severity: alerts.severity }).from(alerts).where(and(eq(alerts.fingerprint, fingerprint), ne(alerts.status, "resolved"))).limit(1);
  if (!wanted) {
    if (live) await clearFingerprints([fingerprint]);
    return;
  }
  if (live?.title === wanted.title && live.severity === wanted.severity) return;
  const { alert, isNew } = await raiseAlert({ fingerprint, source, labels: {}, ...wanted });
  if (isNew) await announceNewAlerts([alert]);
}

/** Clears alerts of things that were paused, deleted or have recovered while nobody was looking. */
export async function clearOwnAlertsExcept(source: OwnSource, keys: (number | string)[]) {
  const wanted = new Set(keys.map((key) => `${source}:${key}`));
  const live = await db.select({ fingerprint: alerts.fingerprint }).from(alerts).where(and(eq(alerts.source, source), isNull(alerts.integrationId), ne(alerts.status, "resolved"), sql`${alerts.fingerprint} like ${`${source}:%`}`));
  await clearFingerprints(live.map((row) => row.fingerprint).filter((fingerprint) => !wanted.has(fingerprint)));
}

/**
 * Ends the maintenance shield of finished changes. Alerts still firing at that
 * point were probably caused by the change, so they surface as new pages.
 */
export async function releaseSuppressed(changeId?: number) {
  const now = new Date();
  const released = await db
    .update(alerts)
    .set({ status: "firing", firingSince: now, escalationLevel: 0 })
    .where(
      and(
        eq(alerts.status, "suppressed"),
        changeId === undefined ? sql`true` : eq(alerts.changeId, changeId),
        sql`not exists (
          select 1 from ${changes} c where c.id = ${alerts.changeId} and c.suppress_alerts
            and (c.status = 'in_progress' or (c.status = 'approved' and c.planned_start <= now() and c.planned_end >= now()))
        )`,
      ),
    )
    .returning();
  if (released.length > 0) await announceNewAlerts(released);
  return released.length;
}

/** Fires the next escalation step without waiting for its delay. False when nobody is left to page. */
export async function escalateNow(alert: Alert, actor: Actor): Promise<boolean> {
  const next = (await loadRouting())(alert)[alert.escalationLevel];
  if (!next) return false;
  // Rewinding the paging clock to that step's due time makes the regular
  // escalation run pick it up, so there is only one code path that pages.
  await db
    .update(alerts)
    .set({ firingSince: new Date(Date.now() - next.delayMinutes * 60_000 - 1000) })
    .where(and(eq(alerts.id, alert.id), eq(alerts.status, "firing")));
  const paged = await runEscalations([alert.id]);
  if (paged === 0) return false;
  await logActivity({
    actorId: actor.id,
    actorName: actor.name,
    verb: "escalated",
    entity: "alert",
    entityId: alert.id,
    summary: `escalated alert “${alert.title}”`,
  });
  return true;
}
