import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { serviceDependencies, services } from "@/db/schema";
import { dependentsOf, probableCause, scorecard, serviceHealth, type ScorecardKey } from "@/lib/ops/health";
import type { ServiceStatusKey } from "@/lib/utils";

/**
 * Every service with what the rest of the console knows about it. One query with
 * grouped sub-selects, so the catalogue costs the same for five services or five hundred.
 */
export async function loadCatalogue() {
  const [rows, facts, edges] = await Promise.all([
    db.select().from(services).orderBy(services.tier, services.name),
    db.execute(sql`
      select s.id,
        (select coalesce(array_agg(i.severity::text), '{}') from incidents i where i.service_id = s.id and i.status <> 'resolved') as incidents,
        a.live as live_alerts, a.critical as critical_alerts,
        m.total as monitors, m.down as monitors_down,
        (select count(*)::int from runbooks r where r.service_id = s.id and r.status = 'published') as runbooks,
        (select count(*)::int from slos o where o.service_id = s.id) as slos,
        (select count(*)::int from backup_jobs j where j.service_id = s.id and j.active) as backups,
        (select count(*)::int from assets x where x.service_id = s.id and x.status <> 'retired') as assets,
        exists (select 1 from changes c where c.status = 'in_progress' and s.id = any(c.service_ids)) as in_maintenance,
        exists (select 1 from escalation_policies e where e.service_id = s.id and e.active) as has_policy
      from services s
      cross join lateral (select count(*)::int as live, count(*) filter (where severity = 'critical')::int as critical from alerts where service_id = s.id and status in ('firing', 'acknowledged')) a
      cross join lateral (select count(*)::int as total, count(*) filter (where state = 'down')::int as down from monitors where service_id = s.id and active) m`),
    db.select().from(serviceDependencies),
  ]);
  const byId = new Map((facts.rows as Record<string, unknown>[]).map((row) => [Number(row.id), row]));
  const list = rows.map((service) => {
    const row = byId.get(service.id) ?? {};
    const n = (key: string) => Number(row[key] ?? 0);
    const incidents = (row.incidents ?? []) as string[];
    const health = serviceHealth({ declared: service.status, incidents, monitorsDown: n("monitors_down"), monitorsTotal: n("monitors"), criticalAlerts: n("critical_alerts"), inMaintenance: Boolean(row.in_maintenance) });
    const checks: Record<ScorecardKey, boolean> = {
      owner: Boolean(service.ownerTeam),
      onCall: service.scheduleId !== null || Boolean(row.has_policy),
      runbook: n("runbooks") > 0,
      monitor: n("monitors") > 0,
      slo: n("slos") > 0,
      dashboard: Boolean(service.dashboardUrl),
      logs: Boolean(service.logsUrl),
      repo: Boolean(service.repoUrl),
      backup: n("backups") > 0,
    };
    return { service, health, card: scorecard(checks), openIncidents: incidents.length, liveAlerts: n("live_alerts"), monitors: n("monitors"), monitorsDown: n("monitors_down"), runbookCount: n("runbooks"), slos: n("slos"), backups: n("backups"), assets: n("assets") };
  });
  const troubled = new Set(list.filter((row) => SERIOUS.has(row.health.status)).map((row) => row.service.id));
  return {
    edges,
    services: list.map((row) => ({ ...row, cause: probableCause(row.service.id, edges, troubled), dependents: dependentsOf(row.service.id, edges).length })),
  };
}
const SERIOUS = new Set<ServiceStatusKey>(["partial_outage", "major_outage"]);

export type Catalogue = Awaited<ReturnType<typeof loadCatalogue>>;
export type CatalogueRow = Catalogue["services"][number];

/** Replaces what a service depends on. */
export async function setDependencies(serviceId: number, ids: number[]) {
  const wanted = [...new Set(ids)].filter((id) => id !== serviceId);
  await db.transaction(async (tx) => {
    await tx.delete(serviceDependencies).where(eq(serviceDependencies.serviceId, serviceId));
    if (wanted.length > 0) await tx.insert(serviceDependencies).values(wanted.map((dependsOnId) => ({ serviceId, dependsOnId })));
  });
}
