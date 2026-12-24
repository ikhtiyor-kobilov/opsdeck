import { aliasedTable, and, asc, desc, eq, gte, ilike, inArray, isNull, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { like, oneOf } from "@/lib/sql";
import { TRACKS } from "@/lib/ops/options";
import {
  alertIntegrations,
  alerts,
  apiTokens,
  changes,
  escalationPolicies,
  incidents,
  notifications,
  runbooks,
  runs,
  services,
  tasks,
  users,
} from "@/db/schema";
import type { SectionKey } from "@/lib/sections";
import { conflictsWith } from "@/lib/ops/changes";

/* --------------------------------------------------------------- alerts */

export type AlertFilter = { state?: string; severity?: string; q?: string; id?: number; limit?: number };

export async function listAlerts({ state = "live", severity, q, id, limit = 200 }: AlertFilter = {}) {
  const filters: SQL[] = [];
  if (id) filters.push(eq(alerts.id, id));
  const exact = oneOf(state, ["firing", "acknowledged", "suppressed", "resolved"] as const);
  if (exact) filters.push(eq(alerts.status, exact));
  else if (state !== "all") filters.push(ne(alerts.status, "resolved"));
  const wanted = oneOf(severity, ["critical", "warning", "info"] as const);
  if (wanted) filters.push(eq(alerts.severity, wanted));
  if (q?.trim()) filters.push(or(ilike(alerts.title, like(q)), ilike(alerts.source, like(q)), sql`${alerts.labels}::text ilike ${like(q)}`)!);

  return db
    .select({
      id: alerts.id,
      title: alerts.title,
      description: alerts.description,
      source: alerts.source,
      severity: alerts.severity,
      status: alerts.status,
      labels: alerts.labels,
      occurrences: alerts.occurrences,
      startsAt: alerts.startsAt,
      firingSince: alerts.firingSince,
      lastReceivedAt: alerts.lastReceivedAt,
      acknowledgedAt: alerts.acknowledgedAt,
      acknowledgedByName: alerts.acknowledgedByName,
      resolvedAt: alerts.resolvedAt,
      escalationLevel: alerts.escalationLevel,
      serviceId: alerts.serviceId,
      serviceName: services.name,
      serviceSlug: services.slug,
      incidentId: alerts.incidentId,
      incidentRef: incidents.ref,
      changeId: alerts.changeId,
      changeRef: changes.ref,
    })
    .from(alerts)
    .leftJoin(services, eq(services.id, alerts.serviceId))
    .leftJoin(incidents, eq(incidents.id, alerts.incidentId))
    .leftJoin(changes, eq(changes.id, alerts.changeId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(
      state === "resolved" ? desc(alerts.resolvedAt) : sql`array_position(array['firing','acknowledged','suppressed','resolved'], ${alerts.status}::text)`,
      alerts.severity,
      desc(alerts.startsAt),
    )
    .limit(limit);
}
export type AlertRow = Awaited<ReturnType<typeof listAlerts>>[number];

export async function listIncidentAlerts(incidentId: number) {
  return db.select({ id: alerts.id, title: alerts.title, status: alerts.status }).from(alerts).where(eq(alerts.incidentId, incidentId)).orderBy(asc(alerts.status), desc(alerts.startsAt)).limit(50);
}

export async function alertCounts() {
  const rows = await db.select({ status: alerts.status, n: sql<number>`count(*)::int` }).from(alerts).where(ne(alerts.status, "resolved")).groupBy(alerts.status);
  const of = (status: string) => Number(rows.find((r) => r.status === status)?.n ?? 0);
  return { firing: of("firing"), acknowledged: of("acknowledged"), suppressed: of("suppressed") };
}

export async function listAlertSources() {
  return db
    .select({
      id: alertIntegrations.id,
      name: alertIntegrations.name,
      kind: alertIntegrations.kind,
      tokenPrefix: alertIntegrations.tokenPrefix,
      serviceId: alertIntegrations.serviceId,
      autoIncident: alertIntegrations.autoIncident,
      autoIncidentSeverity: alertIntegrations.autoIncidentSeverity,
      active: alertIntegrations.active,
      lastReceivedAt: alertIntegrations.lastReceivedAt,
      receivedCount: alertIntegrations.receivedCount,
    })
    .from(alertIntegrations)
    .orderBy(asc(alertIntegrations.id));
}

export async function listPolicies() {
  return db.select().from(escalationPolicies).orderBy(asc(escalationPolicies.id));
}

/** Published runbooks of the services that are in trouble, so the fix is one click from the alert. */
export async function listRunbooksFor(serviceIds: number[]) {
  if (serviceIds.length === 0) return [];
  return db
    .select({ id: runbooks.id, slug: runbooks.slug, title: runbooks.title, serviceId: runbooks.serviceId })
    .from(runbooks)
    .where(and(eq(runbooks.status, "published"), inArray(runbooks.serviceId, serviceIds)))
    .orderBy(asc(runbooks.title));
}

/** What a service page needs from the operations side. */
export async function getServiceOps(serviceId: number) {
  const [live, planned] = await Promise.all([
    db.select({ id: alerts.id, title: alerts.title, severity: alerts.severity, status: alerts.status, startsAt: alerts.startsAt }).from(alerts).where(and(eq(alerts.serviceId, serviceId), ne(alerts.status, "resolved"))).orderBy(asc(alerts.status), desc(alerts.startsAt)).limit(20),
    db.select({ id: changes.id, ref: changes.ref, title: changes.title, status: changes.status, plannedStart: changes.plannedStart }).from(changes).where(and(sql`${serviceId} = any(${changes.serviceIds})`, inArray(changes.status, ["pending_approval", "approved", "in_progress"]))).orderBy(asc(changes.plannedStart)).limit(10),
  ]);
  return { alerts: live, changes: planned };
}

/* ---------------------------------------------------------------- tasks */

export async function listTasks(filter: { q?: string; kind?: string; assignee?: string; incidentId?: number; id?: number; doneSince?: Date } = {}) {
  const filters: SQL[] = [];
  if (filter.q?.trim()) filters.push(or(ilike(tasks.title, like(filter.q)), ilike(tasks.ref, like(filter.q)), ilike(tasks.externalRef, like(filter.q)))!);
  if (filter.kind && filter.kind !== "all") filters.push(eq(tasks.kind, filter.kind));
  if (filter.assignee === "none") filters.push(isNull(tasks.assigneeId));
  else if (filter.assignee && Number.isInteger(Number(filter.assignee))) filters.push(eq(tasks.assigneeId, Number(filter.assignee)));
  if (filter.incidentId) filters.push(eq(tasks.incidentId, filter.incidentId));
  if (filter.id) filters.push(eq(tasks.id, filter.id));
  // The board shows recently finished work, not everything ever done.
  if (filter.doneSince) filters.push(or(ne(tasks.status, "done"), gte(tasks.completedAt, filter.doneSince))!);
  return db
    .select({
      id: tasks.id,
      ref: tasks.ref,
      title: tasks.title,
      description: tasks.description,
      kind: tasks.kind,
      status: tasks.status,
      priority: tasks.priority,
      dueAt: tasks.dueAt,
      completedAt: tasks.completedAt,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      createdByName: tasks.createdByName,
      externalRef: tasks.externalRef,
      assigneeId: tasks.assigneeId,
      assigneeName: users.name,
      assigneeAccent: users.accent,
      serviceId: tasks.serviceId,
      serviceName: services.name,
      incidentId: tasks.incidentId,
      incidentRef: incidents.ref,
    })
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.assigneeId))
    .leftJoin(services, eq(services.id, tasks.serviceId))
    .leftJoin(incidents, eq(incidents.id, tasks.incidentId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(tasks.priority, sql`${tasks.dueAt} asc nulls last`, desc(tasks.id))
    .limit(300);
}
export type TaskRow = Awaited<ReturnType<typeof listTasks>>[number];

/* -------------------------------------------------------------- changes */

const implementer = aliasedTable(users, "implementer");

export async function listChanges(filter: { view?: string; q?: string } = {}) {
  const filters: SQL[] = [];
  if (filter.q?.trim()) filters.push(or(ilike(changes.title, like(filter.q)), ilike(changes.ref, like(filter.q)))!);
  if (filter.view === "closed") filters.push(inArray(changes.status, ["completed", "failed", "cancelled", "rejected"]));
  else if (filter.view === "approval") filters.push(eq(changes.status, "pending_approval"));
  else if (filter.view !== "all") filters.push(inArray(changes.status, ["draft", "pending_approval", "approved", "in_progress"]));
  return db
    .select({
      id: changes.id,
      ref: changes.ref,
      title: changes.title,
      kind: changes.kind,
      risk: changes.risk,
      status: changes.status,
      plannedStart: changes.plannedStart,
      plannedEnd: changes.plannedEnd,
      serviceIds: changes.serviceIds,
      serviceNames: sql<string[]>`coalesce((select array_agg(s.name order by s.name) from services s where s.id = any(${changes.serviceIds})), '{}')`,
      requesterName: changes.requesterName,
      implementerName: implementer.name,
      suppressAlerts: changes.suppressAlerts,
    })
    .from(changes)
    .leftJoin(implementer, eq(implementer.id, changes.implementerId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(filter.view === "closed" || filter.view === "all" ? desc(changes.plannedStart) : asc(changes.plannedStart))
    .limit(200);
}
export type ChangeRow = Awaited<ReturnType<typeof listChanges>>[number];

export async function getChange(id: number) {
  const [row] = await db
    .select({ change: changes, implementerName: implementer.name })
    .from(changes)
    .leftJoin(implementer, eq(implementer.id, changes.implementerId))
    .where(eq(changes.id, id))
    .limit(1);
  if (!row) return null;
  const { change } = row;
  const [affected, overlapping, suppressed] = await Promise.all([
    change.serviceIds.length
      ? db.select({ id: services.id, name: services.name, slug: services.slug, tier: services.tier }).from(services).where(inArray(services.id, change.serviceIds))
      : [],
    db.select().from(changes).where(and(ne(changes.id, id), lt(changes.plannedStart, change.plannedEnd), sql`${changes.plannedEnd} > ${change.plannedStart.toISOString()}::timestamptz`)),
    db.select({ id: alerts.id, title: alerts.title, status: alerts.status, severity: alerts.severity, startsAt: alerts.startsAt }).from(alerts).where(eq(alerts.changeId, id)).orderBy(desc(alerts.startsAt)).limit(20),
  ]);
  return {
    ...row,
    services: affected,
    conflicts: overlapping.filter((other) => conflictsWith(change, other)).map(({ id: otherId, ref, title, plannedStart, plannedEnd, status }) => ({ id: otherId, ref, title, plannedStart, plannedEnd, status })),
    suppressed,
  };
}

/* -------------------------------------------------------------- options */

export async function listMemberOptions() {
  return db.select({ id: users.id, name: users.name, role: users.role }).from(users).where(eq(users.active, true)).orderBy(asc(users.name));
}
export async function listOpenIncidentOptions() {
  return db.select({ id: incidents.id, ref: incidents.ref, title: incidents.title }).from(incidents).where(ne(incidents.status, "resolved")).orderBy(desc(incidents.detectedAt)).limit(100);
}
export async function listTokens(userId: number) {
  return db
    .select({ id: apiTokens.id, name: apiTokens.name, prefix: apiTokens.prefix, readOnly: apiTokens.readOnly, lastUsedAt: apiTokens.lastUsedAt, expiresAt: apiTokens.expiresAt, createdAt: apiTokens.createdAt })
    .from(apiTokens)
    .where(and(eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)))
    .orderBy(desc(apiTokens.createdAt));
}

/* ----------------------------------------------------------------- deck */

const STALE_AFTER = sql`interval '180 days'`;

/** Everything the front page shows: the runbooks first, then what is happening around them. */
/** The front page asks only for the sections this person may open. */
export async function getDeck(userId: number, open: ReadonlySet<SectionKey>) {
  const when = <T,>(section: SectionKey, query: () => PromiseLike<T[]>): PromiseLike<T[]> => (open.has(section) ? query() : Promise.resolve([]));
  const now = new Date();
  const horizon = new Date(now.getTime() + 7 * 86_400_000);
  const [trackRows, totals, running, books, live, serviceRows, openIncidents, planned, work] = await Promise.all([
    when("runbooks", () =>
      db
        .select({
          track: runbooks.track,
          published: sql<number>`count(*) filter (where ${runbooks.status} = 'published')::int`,
          drafts: sql<number>`count(*) filter (where ${runbooks.status} = 'draft')::int`,
          minutes: sql<number>`coalesce(round(avg(${runbooks.estimatedMinutes}) filter (where ${runbooks.status} = 'published')), 0)::int`,
        })
        .from(runbooks)
        .groupBy(runbooks.track),
    ),
    db.execute(sql`
      select
        (select count(*)::int from runbooks where status = 'published') as published,
        (select count(*)::int from runbooks where status = 'published' and updated_at < now() - ${STALE_AFTER}) as stale,
        (select count(*)::int from runs where status = 'completed' and completed_at > now() - interval '30 days') as completed,
        (select count(*)::int from runs where status <> 'running' and started_at > now() - interval '30 days') as finished,
        (select avg(extract(epoch from resolved_at - detected_at))::float from incidents where resolved_at > now() - interval '30 days' and duplicate_of_id is null) as mttr`),
    when("runbooks", () =>
      db
        .select({ id: runs.id, steps: runs.steps, startedAt: runs.startedAt, startedByName: runs.startedByName, title: runbooks.title, slug: runbooks.slug, track: runbooks.track })
        .from(runs)
        .innerJoin(runbooks, eq(runbooks.id, runs.runbookId))
        .where(eq(runs.status, "running"))
        .orderBy(desc(runs.startedAt))
        .limit(6),
    ),
    when("runbooks", () =>
      db
        .select({ id: runbooks.id, slug: runbooks.slug, title: runbooks.title, track: runbooks.track, category: runbooks.category, estimatedMinutes: runbooks.estimatedMinutes, runCount: runbooks.runCount, updatedAt: runbooks.updatedAt, serviceName: services.name })
        .from(runbooks)
        .leftJoin(services, eq(services.id, runbooks.serviceId))
        .where(eq(runbooks.status, "published"))
        .orderBy(desc(runbooks.runCount), desc(runbooks.updatedAt))
        .limit(6),
    ),
    when("alerts", () => listAlerts({ state: "live", limit: 100 })),
    when("services", () => db.select({ id: services.id, name: services.name, slug: services.slug, tier: services.tier, status: services.status }).from(services).orderBy(services.tier, services.name)),
    when("incidents", () =>
      db
        .select({ id: incidents.id, ref: incidents.ref, title: incidents.title, severity: incidents.severity, status: incidents.status, detectedAt: incidents.detectedAt, serviceName: services.name, commanderName: users.name })
        .from(incidents)
        .leftJoin(services, eq(services.id, incidents.serviceId))
        .leftJoin(users, eq(users.id, incidents.commanderId))
        .where(ne(incidents.status, "resolved"))
        .orderBy(incidents.severity, desc(incidents.detectedAt))
        .limit(6),
    ),
    when("changes", () =>
      db
        .select({ id: changes.id, ref: changes.ref, title: changes.title, status: changes.status, risk: changes.risk, plannedStart: changes.plannedStart })
        .from(changes)
        .where(or(eq(changes.status, "in_progress"), and(inArray(changes.status, ["pending_approval", "approved"]), lte(changes.plannedStart, horizon), gte(changes.plannedEnd, now))))
        .orderBy(asc(changes.plannedStart))
        .limit(6),
    ),
    when("tasks", () =>
      db
        .select({ id: tasks.id, ref: tasks.ref, title: tasks.title, priority: tasks.priority, status: tasks.status, dueAt: tasks.dueAt, assigneeName: users.name })
        .from(tasks)
        .leftJoin(users, eq(users.id, tasks.assigneeId))
        .where(and(ne(tasks.status, "done"), or(eq(tasks.assigneeId, userId), isNull(tasks.assigneeId), lt(tasks.dueAt, now))))
        .orderBy(tasks.priority, sql`${tasks.dueAt} asc nulls last`)
        .limit(6),
    ),
  ]);
  const total = (totals.rows[0] ?? {}) as Record<string, unknown>;
  const n = (key: string) => Number(total[key] ?? 0);
  return {
    tracks: TRACKS.map((track) => {
      const row = trackRows.find((candidate) => candidate.track === track);
      return { track, published: Number(row?.published ?? 0), drafts: Number(row?.drafts ?? 0), minutes: Number(row?.minutes ?? 0) };
    }),
    totals: { published: n("published"), stale: n("stale"), completed: n("completed"), finished: n("finished"), mttr: total.mttr === null || total.mttr === undefined ? null : Number(total.mttr) },
    running,
    runbooks: books,
    alerts: live,
    services: serviceRows,
    openIncidents,
    changes: planned,
    tasks: work,
  };
}

/* ---------------------------------------------------------------- pulse */

/**
 * The counters behind every badge, plus a stamp that changes whenever
 * something a page may be showing has changed. Clients poll this one cheap
 * query and only re-render when the stamp moves. A section that is switched
 * off for this person counts as empty.
 */
export async function getPulse(userId: number, open: ReadonlySet<SectionKey>) {
  const result = await db.execute(sql`
    select
      (select count(*)::int from alerts where status = 'firing') as firing,
      (select count(*)::int from incidents where status <> 'resolved') as incidents,
      (select count(*)::int from changes where status = 'pending_approval') as approvals,
      (select count(*)::int from tasks where status <> 'done' and assignee_id = ${userId}) as tasks,
      (select count(*)::int from ${notifications} where user_id = ${userId} and read_at is null) as unread,
      md5(concat_ws('|',
        (select concat(count(*), max(last_received_at), max(acknowledged_at), max(resolved_at), max(last_escalated_at)) from alerts where status <> 'resolved' or resolved_at > now() - interval '1 hour'),
        (select concat(count(*), max(updated_at)) from incidents),
        (select max(id) from incident_updates),
        (select concat(count(*), max(updated_at)) from tasks),
        (select concat(count(*), max(updated_at)) from changes),
        (select concat(count(*), max(updated_at)) from runbooks),
        (select concat(count(*), max(updated_at)) from services),
        (select concat(count(*), max(updated_at)) from documents where visibility = 'team' or owner_id = ${userId}),
        (select concat(count(*), max(updated_at)) from sheets),
        (select concat(count(*), max(completed_at), string_agg(steps::text, '')) from runs where status = 'running' or completed_at > now() - interval '1 hour')
      )) as stamp
  `);
  const row = result.rows[0] as Record<string, unknown>;
  const n = (key: string, section?: SectionKey) => (section && !open.has(section) ? 0 : Number(row[key] ?? 0));
  return {
    firing: n("firing", "alerts"),
    incidents: n("incidents", "incidents"),
    approvals: n("approvals", "changes"),
    tasks: n("tasks", "tasks"),
    unread: n("unread"),
    stamp: String(row.stamp),
  };
}
export type Pulse = Awaited<ReturnType<typeof getPulse>>;

/* -------------------------------------------------------------- reports */

export async function getReport(from: Date, to: Date, timeZone: string) {
  const range = sql`between ${from.toISOString()}::timestamptz and ${to.toISOString()}::timestamptz`;
  const one = async (query: SQL) => ((await db.execute(query)).rows[0] ?? {}) as Record<string, unknown>;
  const many = async (query: SQL) => (await db.execute(query)).rows as Record<string, unknown>[];
  const [inc, ack, paging, noisy, byDay, byService, execution, byRunbook, change, workload] = await Promise.all([
    one(sql`
      select count(*)::int as total,
        count(*) filter (where severity in ('sev1','sev2'))::int as major,
        avg(extract(epoch from resolved_at - detected_at)) filter (where resolved_at is not null)::float as mttr
      from incidents where detected_at ${range} and duplicate_of_id is null`),
    // The first timeline row is written by the system when the incident is
    // declared, so the first human response is the second one.
    one(sql`
      select avg(seconds)::float as mtta from (
        select extract(epoch from u.created_at - i.detected_at) as seconds
        from incidents i
        join lateral (select created_at from incident_updates where incident_id = i.id order by id offset 1 limit 1) u on true
        where i.detected_at ${range}
      ) t where seconds >= 0`),
    one(sql`
      select count(*)::int as total,
        count(*) filter (where severity = 'critical')::int as critical,
        count(*) filter (where status = 'suppressed' or change_id is not null)::int as suppressed,
        avg(extract(epoch from acknowledged_at - firing_since)) filter (where acknowledged_at >= firing_since)::float as mtta,
        count(*) filter (where escalation_level > 1)::int as escalated
      from alerts where created_at ${range}`),
    many(sql`
      select title, source, count(*)::int as raised, sum(occurrences)::int as deliveries
      from alerts where created_at ${range} group by title, source order by raised desc, deliveries desc limit 10`),
    many(sql`
      select to_char(d.day, 'YYYY-MM-DD') as day,
        (select count(*)::int from alerts a where (a.created_at at time zone ${timeZone})::date = d.day) as alerts,
        (select count(*)::int from incidents i where (i.detected_at at time zone ${timeZone})::date = d.day) as incidents
      from generate_series((${from.toISOString()}::timestamptz at time zone ${timeZone})::date, (${to.toISOString()}::timestamptz at time zone ${timeZone})::date, interval '1 day') d(day)
      order by d.day`),
    many(sql`
      select s.name, s.slug, count(i.id)::int as incidents,
        coalesce(sum(extract(epoch from least(coalesce(i.resolved_at, now()), ${to.toISOString()}::timestamptz) - i.detected_at)) filter (where i.severity in ('sev1','sev2')), 0)::float as downtime
      from services s join incidents i on i.service_id = s.id and i.detected_at ${range} and i.duplicate_of_id is null
      group by s.id order by downtime desc, incidents desc limit 10`),
    one(sql`
      select count(*)::int as total,
        count(*) filter (where status = 'completed')::int as completed,
        count(*) filter (where status = 'aborted')::int as aborted
      from runs where status <> 'running' and started_at ${range}`),
    many(sql`
      select b.title, b.slug, count(*)::int as total,
        count(*) filter (where r.status = 'completed')::int as completed,
        avg(extract(epoch from r.completed_at - r.started_at)) filter (where r.status = 'completed')::float as seconds
      from runs r join runbooks b on b.id = r.runbook_id
      where r.status <> 'running' and r.started_at ${range}
      group by b.id order by total desc, b.title limit 10`),
    one(sql`
      select count(*) filter (where status in ('completed','failed'))::int as total,
        count(*) filter (where status = 'completed')::int as completed,
        count(*) filter (where status = 'failed')::int as failed,
        count(*) filter (where kind = 'emergency')::int as emergency
      from changes where planned_start ${range}`),
    many(sql`
      select u.name,
        (select count(*)::int from alerts a where a.acknowledged_by_id = u.id and a.acknowledged_at ${range}) as acks,
        (select count(*)::int from tasks t where t.assignee_id = u.id and t.completed_at ${range}) as tasks,
        (select count(*)::int from runs r where r.started_by_id = u.id and r.status = 'completed' and r.completed_at ${range}) as runs
      from users u where u.active order by u.name`),
  ]);
  const num = (value: unknown) => (value === null || value === undefined ? null : Number(value));
  return {
    incidents: { total: num(inc.total) ?? 0, major: num(inc.major) ?? 0, mttr: num(inc.mttr), mtta: num(ack.mtta) },
    alerts: { total: num(paging.total) ?? 0, critical: num(paging.critical) ?? 0, suppressed: num(paging.suppressed) ?? 0, escalated: num(paging.escalated) ?? 0, mtta: num(paging.mtta) },
    noisy: noisy as { title: string; source: string; raised: number; deliveries: number }[],
    byDay: byDay.map((r) => ({ day: String(r.day), alerts: Number(r.alerts), incidents: Number(r.incidents) })),
    byService: byService as { name: string; slug: string; incidents: number; downtime: number }[],
    runs: { total: num(execution.total) ?? 0, completed: num(execution.completed) ?? 0, aborted: num(execution.aborted) ?? 0 },
    byRunbook: byRunbook.map((row) => ({ title: String(row.title), slug: String(row.slug), total: Number(row.total), completed: Number(row.completed), seconds: num(row.seconds) })),
    changes: { total: num(change.total) ?? 0, completed: num(change.completed) ?? 0, failed: num(change.failed) ?? 0, emergency: num(change.emergency) ?? 0 },
    workload: (workload as { name: string; acks: number; runs: number; tasks: number }[]).filter((row) => row.acks + row.runs + row.tasks > 0),
  };
}
