import { and, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  actionItems,
  activityLog,
  incidentAttachments,
  incidentLinks,
  incidentUpdates,
  incidents,
  reminders,
  oncallShifts,
  runbookRevisions,
  runbooks,
  runs,
  services,
  users,
} from "@/db/schema";

const incidentCard = {
  id: incidents.id,
  ref: incidents.ref,
  title: incidents.title,
  severity: incidents.severity,
  status: incidents.status,
};

export const OPEN_STATUSES = ["open", "investigating", "identified", "monitoring"] as const;

const TREND_DAY_OPTIONS = [7, 14, 30, 90] as const;
export type TrendDays = (typeof TREND_DAY_OPTIONS)[number];

export function isTrendDays(value: unknown): value is TrendDays {
  return TREND_DAY_OPTIONS.includes(value as TrendDays);
}

export async function getDashboard(trendDays: TrendDays = 14) {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [openIncidents, serviceRows, activity, oncallNow, trendResult, metricResult, mttaResult, runRows] =
    await Promise.all([
      db
        .select({
          id: incidents.id,
          ref: incidents.ref,
          title: incidents.title,
          severity: incidents.severity,
          status: incidents.status,
          detectedAt: incidents.detectedAt,
          resolvedAt: incidents.resolvedAt,
          commanderName: users.name,
          serviceName: services.name,
          serviceSlug: services.slug,
        })
        .from(incidents)
        .leftJoin(users, eq(users.id, incidents.commanderId))
        .leftJoin(services, eq(services.id, incidents.serviceId))
        .where(inArray(incidents.status, [...OPEN_STATUSES]))
        .orderBy(incidents.severity, desc(incidents.detectedAt))
        .limit(8),
      db.select().from(services).orderBy(services.tier, services.name),
      db.select().from(activityLog).orderBy(desc(activityLog.createdAt)).limit(12),
      db
        .select({
          id: oncallShifts.id,
          rotation: oncallShifts.rotation,
          startsAt: oncallShifts.startsAt,
          endsAt: oncallShifts.endsAt,
          userName: users.name,
          userAccent: users.accent,
          serviceName: services.name,
        })
        .from(oncallShifts)
        .innerJoin(users, eq(users.id, oncallShifts.userId))
        .leftJoin(services, eq(services.id, oncallShifts.serviceId))
        .where(and(sql`${oncallShifts.startsAt} <= now()`, sql`${oncallShifts.endsAt} >= now()`))
        .orderBy(oncallShifts.startsAt)
        .limit(4),
      db.execute(sql`
        select to_char(d.day, 'YYYY-MM-DD') as day,
               count(i.id)::int as total,
               count(i.id) filter (where i.severity in ('sev1','sev2'))::int as major
        from generate_series(
          current_date - ((${trendDays}::int - 1) * interval '1 day'),
          current_date,
          interval '1 day'
        ) as d(day)
        left join incidents i on date_trunc('day', i.detected_at) = d.day
        group by d.day
        order by d.day
      `),
      db.execute(sql`
        select
          count(*) filter (where i.status <> 'resolved')::int as open_total,
          count(*) filter (where i.severity = 'sev1' and i.status <> 'resolved')::int as sev1_total,
          count(*) filter (where i.detected_at >= ${since})::int as total_30d,
          coalesce(avg(extract(epoch from (i.resolved_at - i.detected_at)))
            filter (where i.resolved_at is not null and i.resolved_at >= ${since}), 0)::float as mttr_seconds,
          (select count(*)::int from runbooks where status = 'published') as runbooks_published,
          (select count(*)::int from services) as services_total
        from incidents i
      `),
      db.execute(sql`
        select coalesce(avg(seconds), 0)::float as mtta_seconds
        from (
          select (extract(epoch from (min(u.created_at) - i.detected_at))) as seconds
          from incidents i
          join incident_updates u on u.incident_id = i.id
          where i.detected_at >= ${since}
          group by i.id
        ) per_incident
      `),
      db
        .select({
          id: runs.id,
          status: runs.status,
          startedAt: runs.startedAt,
          startedByName: runs.startedByName,
          runbookTitle: runbooks.title,
          runbookSlug: runbooks.slug,
        })
        .from(runs)
        .innerJoin(runbooks, eq(runbooks.id, runs.runbookId))
        .orderBy(desc(runs.startedAt))
        .limit(6),
    ]);

  const trend = (trendResult.rows as { day: string; total: number; major: number }[]).map((r) => ({
    day: r.day,
    total: Number(r.total),
    major: Number(r.major),
  }));

  const m = (metricResult.rows as Record<string, unknown>[])[0] ?? {};
  const mttaRow = (mttaResult.rows as { mtta_seconds: number }[])[0];

  return {
    openIncidents,
    services: serviceRows,
    activity,
    oncallNow,
    trend,
    trendDays,
    runRows,
    metrics: {
      openTotal: Number(m.open_total ?? 0),
      sev1Total: Number(m.sev1_total ?? 0),
      total30d: Number(m.total_30d ?? 0),
      mttrSeconds: Number(m.mttr_seconds ?? 0),
      mttaSeconds: Number(mttaRow?.mtta_seconds ?? 0),
      runbooksPublished: Number(m.runbooks_published ?? 0),
      servicesTotal: Number(m.services_total ?? 0),
    },
  };
}

export async function listRunbooks(params: {
  q?: string;
  service?: string;
  status?: string;
  tag?: string;
}) {
  const filters = [];
  if (params.q) {
    filters.push(
      or(
        sql`${runbooks.title} ilike ${"%" + params.q + "%"}`,
        sql`${runbooks.summary} ilike ${"%" + params.q + "%"}`,
        sql`${runbooks.body} ilike ${`%${params.q}%`}`,
      ),
    );
  }
  if (params.status && params.status !== "all") {
    filters.push(eq(runbooks.status, params.status as "draft" | "published" | "deprecated"));
  }
  if (params.service && params.service !== "all") {
    filters.push(eq(services.slug, params.service));
  }
  if (params.tag) {
    filters.push(sql`${params.tag} = any(${runbooks.tags})`);
  }

  return db
    .select({
      id: runbooks.id,
      slug: runbooks.slug,
      title: runbooks.title,
      summary: runbooks.summary,
      category: runbooks.category,
      tags: runbooks.tags,
      status: runbooks.status,
      version: runbooks.version,
      estimatedMinutes: runbooks.estimatedMinutes,
      runCount: runbooks.runCount,
      lastRunAt: runbooks.lastRunAt,
      updatedAt: runbooks.updatedAt,
      serviceName: services.name,
      serviceSlug: services.slug,
      authorName: users.name,
    })
    .from(runbooks)
    .leftJoin(services, eq(services.id, runbooks.serviceId))
    .leftJoin(users, eq(users.id, runbooks.authorId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(runbooks.updatedAt))
    .limit(100);
}

export async function getRunbook(slug: string) {
  const rows = await db
    .select({
      runbook: runbooks,
      serviceName: services.name,
      serviceSlug: services.slug,
      serviceTier: services.tier,
      authorName: users.name,
    })
    .from(runbooks)
    .leftJoin(services, eq(services.id, runbooks.serviceId))
    .leftJoin(users, eq(users.id, runbooks.authorId))
    .where(eq(runbooks.slug, slug))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  const [revisions, runHistory, relatedIncidents] = await Promise.all([
    db
      .select()
      .from(runbookRevisions)
      .where(eq(runbookRevisions.runbookId, row.runbook.id))
      .orderBy(desc(runbookRevisions.version))
      .limit(10),
    db
      .select({
        id: runs.id,
        status: runs.status,
        startedAt: runs.startedAt,
        completedAt: runs.completedAt,
        startedByName: runs.startedByName,
        steps: runs.steps,
      })
      .from(runs)
      .where(eq(runs.runbookId, row.runbook.id))
      .orderBy(desc(runs.startedAt))
      .limit(5),
    db
      .select({
        id: incidents.id,
        ref: incidents.ref,
        title: incidents.title,
        severity: incidents.severity,
        status: incidents.status,
      })
      .from(incidents)
      .where(eq(incidents.runbookId, row.runbook.id))
      .orderBy(desc(incidents.detectedAt))
      .limit(5),
  ]);

  return { ...row, revisions, runHistory, relatedIncidents };
}

export async function listIncidents(params: { status?: string; severity?: string; q?: string }) {
  const filters = [];
  if (params.status === "open") filters.push(inArray(incidents.status, [...OPEN_STATUSES]));
  else if (params.status && params.status !== "all")
    filters.push(eq(incidents.status, params.status as "open"));
  if (params.severity && params.severity !== "all")
    filters.push(eq(incidents.severity, params.severity as "sev1"));
  if (params.q)
    filters.push(
      or(
        sql`${incidents.title} ilike ${"%" + params.q + "%"}`,
        sql`${incidents.ref} ilike ${"%" + params.q + "%"}`,
      ),
    );

  return db
    .select({
      id: incidents.id,
      ref: incidents.ref,
      title: incidents.title,
      severity: incidents.severity,
      status: incidents.status,
      detectedAt: incidents.detectedAt,
      resolvedAt: incidents.resolvedAt,
      impact: incidents.impact,
      commanderName: users.name,
      serviceName: services.name,
      serviceSlug: services.slug,
      updates: sql<number>`(select count(*) from incident_updates u where u.incident_id = ${incidents.id})`,
    })
    .from(incidents)
    .leftJoin(users, eq(users.id, incidents.commanderId))
    .leftJoin(services, eq(services.id, incidents.serviceId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(incidents.detectedAt))
    .limit(100);
}

export async function getIncident(id: number) {
  const rows = await db
    .select({
      incident: incidents,
      commanderName: users.name,
      serviceName: services.name,
      serviceSlug: services.slug,
      runbookTitle: runbooks.title,
      runbookSlug: runbooks.slug,
    })
    .from(incidents)
    .leftJoin(users, eq(users.id, incidents.commanderId))
    .leftJoin(services, eq(services.id, incidents.serviceId))
    .leftJoin(runbooks, eq(runbooks.id, incidents.runbookId))
    .where(eq(incidents.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const [updates, actions, activeRuns, duplicateOfRow, duplicates, linksOut, linksIn, attachments] =
    await Promise.all([
    db
      .select()
      .from(incidentUpdates)
      .where(eq(incidentUpdates.incidentId, id))
      .orderBy(desc(incidentUpdates.createdAt)),
    db
      .select()
      .from(actionItems)
      .where(eq(actionItems.incidentId, id))
      .orderBy(actionItems.done, desc(actionItems.createdAt)),
    db
      .select({
        id: runs.id,
        status: runs.status,
        steps: runs.steps,
        startedAt: runs.startedAt,
        startedByName: runs.startedByName,
        runbookTitle: runbooks.title,
        runbookSlug: runbooks.slug,
      })
      .from(runs)
      .innerJoin(runbooks, eq(runbooks.id, runs.runbookId))
      .where(and(eq(runs.incidentId, id), ne(runs.status, "aborted")))
      .orderBy(desc(runs.startedAt))
      .limit(3),
    row.incident.duplicateOfId
      ? db.select(incidentCard).from(incidents).where(eq(incidents.id, row.incident.duplicateOfId)).limit(1)
      : Promise.resolve([]),
    db.select(incidentCard).from(incidents).where(eq(incidents.duplicateOfId, id)),
    db
      .select({ linkId: incidentLinks.id, other: incidentCard })
      .from(incidentLinks)
      .innerJoin(incidents, eq(incidents.id, incidentLinks.linkedIncidentId))
      .where(eq(incidentLinks.incidentId, id)),
    db
      .select({ linkId: incidentLinks.id, other: incidentCard })
      .from(incidentLinks)
      .innerJoin(incidents, eq(incidents.id, incidentLinks.incidentId))
      .where(eq(incidentLinks.linkedIncidentId, id)),
    db
      .select({
        id: incidentAttachments.id,
        filename: incidentAttachments.filename,
        mimeType: incidentAttachments.mimeType,
        size: incidentAttachments.size,
        authorName: incidentAttachments.authorName,
        createdAt: incidentAttachments.createdAt,
      })
      .from(incidentAttachments)
      .where(eq(incidentAttachments.incidentId, id))
      .orderBy(desc(incidentAttachments.createdAt)),
  ]);

  return {
    ...row,
    updates,
    actions,
    activeRuns,
    duplicateOf: duplicateOfRow[0] ?? null,
    duplicates,
    links: [...linksOut, ...linksIn],
    attachments,
  };
}

export async function listIncidentOptions(excludeId: number) {
  return db
    .select({ id: incidents.id, ref: incidents.ref, title: incidents.title })
    .from(incidents)
    .where(ne(incidents.id, excludeId))
    .orderBy(desc(incidents.createdAt))
    .limit(50);
}

export async function listServicesWithHealth() {
  return db
    .select({
      service: services,
      runbookCount: sql<number>`(select count(*) from runbooks r where r.service_id = ${services.id})`,
      openIncidents: sql<number>`(select count(*) from incidents i where i.service_id = ${services.id} and i.status <> 'resolved')`,
      incident30d: sql<number>`(select count(*) from incidents i where i.service_id = ${services.id} and i.detected_at > now() - interval '30 days')`,
    })
    .from(services)
    .orderBy(services.tier, services.name);
}

export async function getService(slug: string) {
  const rows = await db
    .select()
    .from(services)
    .where(eq(services.slug, slug))
    .limit(1);
  const service = rows[0];
  if (!service) return null;
  const [books, incs, shifts] = await Promise.all([
    db
      .select({
        id: runbooks.id,
        slug: runbooks.slug,
        title: runbooks.title,
        status: runbooks.status,
        category: runbooks.category,
        estimatedMinutes: runbooks.estimatedMinutes,
      })
      .from(runbooks)
      .where(eq(runbooks.serviceId, service.id))
      .orderBy(runbooks.title),
    db
      .select()
      .from(incidents)
      .where(eq(incidents.serviceId, service.id))
      .orderBy(desc(incidents.detectedAt))
      .limit(10),
    db
      .select({
        id: oncallShifts.id,
        rotation: oncallShifts.rotation,
        startsAt: oncallShifts.startsAt,
        endsAt: oncallShifts.endsAt,
        userName: users.name,
      })
      .from(oncallShifts)
      .innerJoin(users, eq(users.id, oncallShifts.userId))
      .where(eq(oncallShifts.serviceId, service.id))
      .orderBy(oncallShifts.startsAt)
      .limit(10),
  ]);
  return { service, runbooks: books, incidents: incs, shifts };
}

export async function listOncall() {
  const [current, upcoming] = await Promise.all([
    db
      .select({
        id: oncallShifts.id,
        rotation: oncallShifts.rotation,
        startsAt: oncallShifts.startsAt,
        endsAt: oncallShifts.endsAt,
        userName: users.name,
        userAccent: users.accent,
        userTeam: users.team,
        serviceName: services.name,
      })
      .from(oncallShifts)
      .innerJoin(users, eq(users.id, oncallShifts.userId))
      .leftJoin(services, eq(services.id, oncallShifts.serviceId))
      .where(and(sql`${oncallShifts.startsAt} <= now()`, sql`${oncallShifts.endsAt} >= now()`))
      .orderBy(oncallShifts.startsAt),
    db
      .select({
        id: oncallShifts.id,
        rotation: oncallShifts.rotation,
        startsAt: oncallShifts.startsAt,
        endsAt: oncallShifts.endsAt,
        userName: users.name,
        userAccent: users.accent,
        serviceName: services.name,
      })
      .from(oncallShifts)
      .innerJoin(users, eq(users.id, oncallShifts.userId))
      .leftJoin(services, eq(services.id, oncallShifts.serviceId))
      .where(sql`${oncallShifts.startsAt} > now()`)
      .orderBy(oncallShifts.startsAt)
      .limit(24),
  ]);
  return { current, upcoming };
}

export async function listActivity(limit = 60) {
  return db.select().from(activityLog).orderBy(desc(activityLog.createdAt)).limit(limit);
}

export async function listReminders(userId: number) {
  const [open, done] = await Promise.all([
    db
      .select({
        id: reminders.id,
        title: reminders.title,
        notes: reminders.notes,
        dueAt: reminders.dueAt,
        channelId: reminders.channelId,
        notifiedAt: reminders.notifiedAt,
        snoozedUntil: reminders.snoozedUntil,
        incidentId: reminders.incidentId,
        incidentRef: incidents.ref,
        ownerName: users.name,
      })
      .from(reminders)
      .innerJoin(users, eq(users.id, reminders.userId))
      .leftJoin(incidents, eq(incidents.id, reminders.incidentId))
      .where(and(eq(reminders.userId, userId), isNull(reminders.doneAt)))
      .orderBy(reminders.dueAt)
      .limit(60),
    db
      .select({
        id: reminders.id,
        title: reminders.title,
        dueAt: reminders.dueAt,
        doneAt: reminders.doneAt,
      })
      .from(reminders)
      .where(and(eq(reminders.userId, userId), isNotNull(reminders.doneAt)))
      .orderBy(desc(reminders.dueAt))
      .limit(12),
  ]);
  return { open, done };
}

export async function listTeam() {
  return db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      team: users.team,
      accent: users.accent,
      active: users.active,
      totpEnabled: users.totpEnabled,
      lastSeenAt: users.lastSeenAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(users.role, users.name);
}

export async function listServiceOptions() {
  return db
    .select({ id: services.id, name: services.name, slug: services.slug, tier: services.tier })
    .from(services)
    .orderBy(services.name);
}

export async function listRunbookOptions() {
  return db
    .select({ id: runbooks.id, title: runbooks.title, slug: runbooks.slug })
    .from(runbooks)
    .where(eq(runbooks.status, "published"))
    .orderBy(runbooks.title);
}

export async function globalSearch(q: string) {
  if (!q || q.trim().length < 2) return { runbooks: [], incidents: [], services: [] };
  const term = `%${q.trim()}%`;
  const [books, incs, svcs] = await Promise.all([
    db
      .select({ slug: runbooks.slug, title: runbooks.title, category: runbooks.category })
      .from(runbooks)
      .where(or(sql`${runbooks.title} ilike ${term}`, sql`${runbooks.body} ilike ${term}`))
      .limit(5),
    db
      .select({ id: incidents.id, ref: incidents.ref, title: incidents.title, status: incidents.status })
      .from(incidents)
      .where(or(sql`${incidents.title} ilike ${term}`, sql`${incidents.ref} ilike ${term}`))
      .limit(5),
    db
      .select({ slug: services.slug, name: services.name, status: services.status })
      .from(services)
      .where(sql`${services.name} ilike ${term}`)
      .limit(5),
  ]);
  return { runbooks: books, incidents: incs, services: svcs };
}

export async function recentRunbookRuns(limit = 5) {
  return db
    .select({
      id: runs.id,
      status: runs.status,
      startedAt: runs.startedAt,
      runbookTitle: runbooks.title,
      runbookSlug: runbooks.slug,
      startedByName: runs.startedByName,
    })
    .from(runs)
    .innerJoin(runbooks, eq(runbooks.id, runs.runbookId))
    .where(gte(runs.startedAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)))
    .orderBy(desc(runs.startedAt))
    .limit(limit);
}
