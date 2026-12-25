import { and, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { changes, deployments, incidents, services } from "@/db/schema";
import { computeDora, type DeploymentFact } from "@/lib/ops/dora";
import { ENVIRONMENTS, type Environment } from "@/lib/ops/options";
import { oneOf } from "@/lib/sql";

const listed = {
  id: deployments.id,
  serviceId: deployments.serviceId,
  serviceName: services.name,
  serviceSlug: services.slug,
  environment: deployments.environment,
  version: deployments.version,
  status: deployments.status,
  commitSha: deployments.commitSha,
  committedAt: deployments.committedAt,
  startedAt: deployments.startedAt,
  finishedAt: deployments.finishedAt,
  unplanned: deployments.unplanned,
  url: deployments.url,
  note: deployments.note,
  actorName: deployments.actorName,
  changeId: deployments.changeId,
  changeRef: changes.ref,
  incidentId: deployments.incidentId,
  incidentRef: incidents.ref,
};

const rows = () =>
  db
    .select(listed)
    .from(deployments)
    .innerJoin(services, eq(services.id, deployments.serviceId))
    .leftJoin(changes, eq(changes.id, deployments.changeId))
    .leftJoin(incidents, eq(incidents.id, deployments.incidentId));

export async function listDeployments(filter: { environment?: string; service?: string; serviceId?: number; incidentId?: number; limit?: number; offset?: number } = {}) {
  const environment = oneOf(filter.environment, ENVIRONMENTS);
  return rows()
    .where(
      and(
        environment ? eq(deployments.environment, environment) : undefined,
        filter.service ? eq(services.slug, filter.service) : undefined,
        filter.serviceId ? eq(deployments.serviceId, filter.serviceId) : undefined,
        filter.incidentId ? eq(deployments.incidentId, filter.incidentId) : undefined,
      ),
    )
    .orderBy(desc(deployments.startedAt), desc(deployments.id))
    .limit(filter.limit ?? 100)
    .offset(filter.offset ?? 0);
}
export type DeploymentRow = Awaited<ReturnType<typeof listDeployments>>[number];

const SUSPECT_HOURS = 24;

/**
 * What went out shortly before an incident, on the service itself or on something
 * it depends on. Most outages follow a change, so this is the first question asked.
 */
export async function suspectsFor(incident: { id: number; detectedAt: Date }, serviceIds: number[]) {
  if (serviceIds.length === 0) return [];
  const from = new Date(incident.detectedAt.getTime() - SUSPECT_HOURS * 3_600_000);
  return rows()
    .where(or(eq(deployments.incidentId, incident.id), and(inArray(deployments.serviceId, serviceIds), eq(deployments.environment, "production"), gte(deployments.startedAt, from), lte(deployments.startedAt, incident.detectedAt))))
    .orderBy(desc(deployments.startedAt))
    .limit(8);
}

export async function deliveryReport(from: Date, days: number, filter: { environment?: Environment; service?: string } = {}) {
  const facts: DeploymentFact[] = await db
    .select({ serviceId: deployments.serviceId, status: deployments.status, startedAt: deployments.startedAt, finishedAt: deployments.finishedAt, committedAt: deployments.committedAt, unplanned: deployments.unplanned, incidentId: deployments.incidentId, incidentResolvedAt: incidents.resolvedAt })
    .from(deployments)
    .innerJoin(services, eq(services.id, deployments.serviceId))
    .leftJoin(incidents, eq(incidents.id, deployments.incidentId))
    .where(and(gte(deployments.startedAt, new Date(from.getTime() - days * 86_400_000)), eq(deployments.environment, filter.environment ?? "production"), filter.service ? eq(services.slug, filter.service) : undefined));
  // The same span before it, to show which way things are moving.
  return { current: computeDora(facts.filter((row) => row.startedAt >= from), days), previous: computeDora(facts.filter((row) => row.startedAt < from), days) };
}

export async function deploymentsByDay(from: Date, timeZone: string, filter: { service?: string } = {}) {
  const result = await db.execute<{ day: string; n: number }>(sql`
    select to_char(d.day, 'YYYY-MM-DD') as day, count(p.id)::int as n
    from generate_series((${from.toISOString()}::timestamptz at time zone ${timeZone})::date, (now() at time zone ${timeZone})::date, interval '1 day') d(day)
    left join (select x.id, x.started_at from deployments x join services s on s.id = x.service_id
      where x.environment = 'production' and x.status <> 'in_progress' and x.started_at >= ${from.toISOString()}::timestamptz ${filter.service ? sql`and s.slug = ${filter.service}` : sql``}) p
      on (p.started_at at time zone ${timeZone})::date = d.day
    group by d.day order by d.day`);
  return result.rows.map((row) => ({ day: row.day, value: Number(row.n) }));
}

/** What runs where: the latest good deployment of each service in each environment. */
export async function runningVersions(serviceId?: number) {
  const result = await db.execute(sql`
    select distinct on (d.service_id, d.environment) d.service_id, s.name, s.slug, d.environment, d.version, d.started_at
    from deployments d join services s on s.id = d.service_id
    where d.status = 'succeeded' ${serviceId ? sql`and d.service_id = ${serviceId}` : sql``}
    order by d.service_id, d.environment, d.started_at desc, d.id desc`);
  return (result.rows as { service_id: number; name: string; slug: string; environment: Environment; version: string; started_at: string | Date }[]).map((row) => ({ serviceId: row.service_id, name: row.name, slug: row.slug, environment: row.environment, version: row.version, at: new Date(row.started_at) }));
}
