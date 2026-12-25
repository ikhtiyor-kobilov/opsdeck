import { and, asc, count, desc, eq, ilike, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens, documents, notifications, reminders, runbooks, runs, sheets, tasks, users } from "@/db/schema";
import { visibleTo } from "@/lib/knowledge/access";
import { TASK_STATUSES } from "@/lib/ops/options";
import { PAGE_SIZE, paged, type Slice } from "@/lib/paging";
import type { SectionKey } from "@/lib/sections";
import { like } from "@/lib/sql";

/* ---------------------------------------------------------------- tasks */

type TaskFilter = { q?: string; kind?: string; assignee?: string; id?: number; status?: TaskStatus };
type TaskStatus = (typeof TASK_STATUSES)[number];

function taskFilters(filter: TaskFilter): SQL | undefined {
  const filters: SQL[] = [];
  if (filter.q?.trim()) filters.push(or(ilike(tasks.title, like(filter.q)), ilike(tasks.ref, like(filter.q)), ilike(tasks.externalRef, like(filter.q)))!);
  if (filter.kind && filter.kind !== "all") filters.push(eq(tasks.kind, filter.kind));
  if (filter.assignee === "none") filters.push(isNull(tasks.assigneeId));
  else if (filter.assignee && Number.isInteger(Number(filter.assignee))) filters.push(eq(tasks.assigneeId, Number(filter.assignee)));
  if (filter.id) filters.push(eq(tasks.id, filter.id));
  if (filter.status) filters.push(eq(tasks.status, filter.status));
  return and(...filters);
}

export async function listTasks(filter: TaskFilter = {}, slice: Slice = {}) {
  const where = taskFilters(filter);
  return paged(slice, db.select({ total: count() }).from(tasks).where(where), (limit, offset) => db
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
    })
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.assigneeId))
    .where(where)
    // Finished work is looked up by when it was finished, the rest by what comes next.
    .orderBy(...(filter.status === "done" ? [sql`${tasks.completedAt} desc nulls last`] : [tasks.priority, sql`${tasks.dueAt} asc nulls last`]), desc(tasks.id))
    .limit(limit)
    .offset(offset));
}
export type TaskRow = Awaited<ReturnType<typeof listTasks>>["rows"][number];

/** The board: the first cards of every column, and how many there are in all. `steps` is how often "show more" was pressed. */
export async function listBoard(filter: TaskFilter, steps: Partial<Record<TaskStatus, number>>) {
  const columns = await Promise.all(TASK_STATUSES.map((status) => listTasks({ ...filter, status }, { size: PAGE_SIZE * (steps[status] ?? 1) })));
  return { tasks: columns.flatMap((column) => column.rows), totals: Object.fromEntries(TASK_STATUSES.map((status, index) => [status, columns[index]!.total])) as Record<TaskStatus, number> };
}

/* -------------------------------------------------------------- options */

export async function listMemberOptions() {
  return db.select({ id: users.id, name: users.name, role: users.role, accent: users.accent }).from(users).where(eq(users.active, true)).orderBy(asc(users.name));
}
export async function listTokens(userId: number) {
  return db
    .select({ id: apiTokens.id, name: apiTokens.name, prefix: apiTokens.prefix, readOnly: apiTokens.readOnly, lastUsedAt: apiTokens.lastUsedAt, expiresAt: apiTokens.expiresAt, createdAt: apiTokens.createdAt })
    .from(apiTokens)
    .where(and(eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)))
    .orderBy(desc(apiTokens.createdAt));
}

/* ----------------------------------------------------------------- deck */

const RECENT = 8;
export type Recent = { section: "runbooks" | "documents" | "notes" | "sheets"; title: string; href: string; updatedAt: Date };

/** Everything the front page shows. It asks only for the sections this person may open. */
export async function getDeck(userId: number, open: ReadonlySet<SectionKey>) {
  const when = <T,>(section: SectionKey, query: () => PromiseLike<T[]>): PromiseLike<T[]> => (open.has(section) ? query() : Promise.resolve([]));
  const [running, work, alarms, books, texts, tables] = await Promise.all([
    when("runbooks", () =>
      db
        .select({ id: runs.id, steps: runs.steps, startedAt: runs.startedAt, startedByName: runs.startedByName, title: runbooks.title, slug: runbooks.slug })
        .from(runs)
        .innerJoin(runbooks, eq(runbooks.id, runs.runbookId))
        .where(eq(runs.status, "running"))
        .orderBy(desc(runs.startedAt))
        .limit(6),
    ),
    when("tasks", () =>
      db
        .select({ id: tasks.id, ref: tasks.ref, title: tasks.title, status: tasks.status, priority: tasks.priority, dueAt: tasks.dueAt })
        .from(tasks)
        .where(and(ne(tasks.status, "done"), eq(tasks.assigneeId, userId)))
        // What is late or due first, then by priority.
        .orderBy(sql`${tasks.dueAt} asc nulls last`, tasks.priority)
        .limit(12),
    ),
    when("reminders", () =>
      db
        .select({ id: reminders.id, title: reminders.title, dueAt: sql<Date>`coalesce(${reminders.snoozedUntil}, ${reminders.dueAt})`.mapWith(reminders.dueAt) })
        .from(reminders)
        .where(and(eq(reminders.userId, userId), isNull(reminders.doneAt)))
        .orderBy(sql`coalesce(${reminders.snoozedUntil}, ${reminders.dueAt})`)
        .limit(6),
    ),
    when("runbooks", () => db.select({ title: runbooks.title, slug: runbooks.slug, updatedAt: runbooks.updatedAt }).from(runbooks).orderBy(desc(runbooks.updatedAt)).limit(RECENT)),
    open.has("documents") || open.has("notes")
      ? db
          .select({ id: documents.id, kind: documents.kind, title: documents.title, updatedAt: documents.updatedAt })
          .from(documents)
          .where(and(visibleTo(documents, userId), open.has("notes") ? undefined : ne(documents.kind, "note"), open.has("documents") ? undefined : eq(documents.kind, "note")))
          .orderBy(desc(documents.updatedAt))
          .limit(RECENT)
      : [],
    when("sheets", () => db.select({ id: sheets.id, title: sheets.title, updatedAt: sheets.updatedAt }).from(sheets).where(visibleTo(sheets, userId)).orderBy(desc(sheets.updatedAt)).limit(RECENT)),
  ]);
  const recent: Recent[] = [
    ...books.map(({ slug, ...row }) => ({ ...row, section: "runbooks" as const, href: `/runbooks/${slug}` })),
    ...texts.map(({ id, kind, ...row }) => (kind === "note" ? { ...row, section: "notes" as const, href: `/notes/${id}` } : { ...row, section: "documents" as const, href: `/documents/${id}` })),
    ...tables.map(({ id, ...row }) => ({ ...row, section: "sheets" as const, href: `/sheets/${id}` })),
  ]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, RECENT);
  return { running, tasks: work, reminders: alarms, recent };
}

/* ---------------------------------------------------------------- pulse */

/**
 * The counters behind the badges, plus a stamp that changes whenever something
 * a page may be showing has changed. Clients poll this one cheap query and only
 * re-render when the stamp moves. A section that is switched off for this
 * person counts as empty.
 */
export async function getPulse(userId: number, open: ReadonlySet<SectionKey>) {
  const result = await db.execute(sql`
    select
      (select count(*)::int from tasks where status <> 'done' and assignee_id = ${userId}) as tasks,
      (select count(*)::int from tasks where status <> 'done' and assignee_id = ${userId} and due_at < now()) as overdue,
      (select count(*)::int from ${notifications} where user_id = ${userId} and read_at is null) as unread,
      md5(concat_ws('|',
        (select concat(count(*), max(updated_at)) from tasks),
        (select concat(count(*), max(updated_at)) from runbooks),
        (select concat(count(*), max(updated_at)) from documents where visibility = 'team' or owner_id = ${userId}),
        (select concat(count(*), max(updated_at)) from sheets where visibility = 'team' or owner_id = ${userId}),
        (select concat(count(*), max(id)) from files where listed),
        (select concat(count(*), max(notified_at), max(done_at), max(snoozed_until)) from reminders where user_id = ${userId}),
        (select concat(count(*), max(completed_at), string_agg(steps::text, '' order by id)) from runs where status = 'running' or completed_at > now() - interval '1 hour')
      )) as stamp
  `);
  const row = result.rows[0] as Record<string, unknown>;
  const n = (key: string, section?: SectionKey) => (section && !open.has(section) ? 0 : Number(row[key] ?? 0));
  return { tasks: n("tasks", "tasks"), overdue: n("overdue", "tasks"), unread: n("unread"), stamp: String(row.stamp) };
}
export type Pulse = Awaited<ReturnType<typeof getPulse>>;
