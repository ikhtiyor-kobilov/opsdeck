import { and, desc, eq, getTableColumns, ilike, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { TRACKS } from "@/lib/ops/options";
import { like, oneOf } from "@/lib/sql";
import {
  activityLog,
  incidentAttachments,
  incidentSeverityEnum,
  incidentStatusEnum,
  runbookStatusEnum,
  incidentLinks,
  incidentUpdates,
  incidents,
  reminders,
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

export async function listRunbooks(params: {
  q?: string;
  service?: string;
  status?: string;
  tag?: string;
  track?: string;
}) {
  const filters = [];
  const track = oneOf(params.track, TRACKS);
  if (track) filters.push(eq(runbooks.track, track));
  if (params.q?.trim()) {
    const term = like(params.q);
    filters.push(or(ilike(runbooks.title, term), ilike(runbooks.summary, term), ilike(runbooks.body, term)));
  }
  const status = oneOf(params.status, runbookStatusEnum.enumValues);
  if (status) filters.push(eq(runbooks.status, status));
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
      track: runbooks.track,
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
  else {
    const status = oneOf(params.status, incidentStatusEnum.enumValues);
    if (status) filters.push(eq(incidents.status, status));
  }
  const severity = oneOf(params.severity, incidentSeverityEnum.enumValues);
  if (severity) filters.push(eq(incidents.severity, severity));
  if (params.q?.trim()) filters.push(or(ilike(incidents.title, like(params.q)), ilike(incidents.ref, like(params.q))));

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
      commanderAccent: users.accent,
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
  const [updates, activeRuns, duplicateOfRow, duplicates, linksOut, linksIn, attachments] =
    await Promise.all([
    db
      .select({ ...getTableColumns(incidentUpdates), authorAccent: users.accent })
      .from(incidentUpdates)
      .leftJoin(users, eq(users.id, incidentUpdates.authorId))
      .where(eq(incidentUpdates.incidentId, id))
      .orderBy(desc(incidentUpdates.createdAt)),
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

/*
 * In a query on one table Drizzle writes a column as "id", without the table.
 * Inside a sub-select that name belongs to the inner table, so the outer row has
 * to be named in full: ${services}.id.
 */
export async function listServicesWithHealth() {
  return db
    .select({
      service: services,
      runbookCount: sql<number>`(select count(*)::int from runbooks r where r.service_id = ${services}.id and r.status = 'published')`,
      openIncidents: sql<number>`(select count(*)::int from incidents i where i.service_id = ${services}.id and i.status <> 'resolved')`,
      liveAlerts: sql<number>`(select count(*)::int from alerts a where a.service_id = ${services}.id and a.status in ('firing', 'acknowledged'))`,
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
  const [books, incs] = await Promise.all([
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
  ]);
  return { service, runbooks: books, incidents: incs };
}

const ACTIVITY_PAGE = 100;

/** One page of the audit trail, newest first. `before` is the id the previous page ended on. */
export async function listActivity(params: { q?: string; actor?: string; entity?: string; before?: string }) {
  const before = Number(params.before);
  const actorId = Number(params.actor);
  const rows = await db
    .select({ entry: activityLog, accent: users.accent })
    .from(activityLog)
    .leftJoin(users, eq(users.id, activityLog.actorId))
    .where(
      and(
        params.q ? or(ilike(activityLog.summary, like(params.q)), ilike(activityLog.actorName, like(params.q))) : undefined,
        params.actor === "system" ? isNull(activityLog.actorId) : Number.isInteger(actorId) && actorId > 0 ? eq(activityLog.actorId, actorId) : undefined,
        params.entity ? eq(activityLog.entity, params.entity) : undefined,
        Number.isInteger(before) && before > 0 ? lt(activityLog.id, before) : undefined,
      ),
    )
    .orderBy(desc(activityLog.id))
    .limit(ACTIVITY_PAGE + 1);
  return { rows: rows.slice(0, ACTIVITY_PAGE), next: rows.length > ACTIVITY_PAGE ? rows[ACTIVITY_PAGE - 1]!.entry.id : null };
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

export async function listRunbookCategories() {
  const rows = await db.selectDistinct({ category: runbooks.category }).from(runbooks).orderBy(runbooks.category);
  return rows.map((row) => row.category);
}
