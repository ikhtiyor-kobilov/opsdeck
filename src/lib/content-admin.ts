import { and, count, desc, eq, ilike, inArray, isNull, ne, not, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { alerts, changes, documents, files, incidents, reminders, runbooks, services, sheets, tasks, users } from "@/db/schema";
import type { SessionUser } from "@/lib/auth";
import type { Visibility } from "@/lib/knowledge/options";
import type { SectionKey } from "@/lib/sections";

/**
 * Everything people have written, seen by the owner of the workspace: list,
 * search, delete, hand over. Private records of other people are listed
 * without their title and can be deleted but not read, so "private" keeps
 * meaning what it says.
 */
export const CONTENT_KINDS = ["tasks", "notes", "documents", "sheets", "files", "runbooks", "services", "incidents", "changes", "alerts", "reminders"] as const satisfies readonly SectionKey[];
export type ContentKind = (typeof CONTENT_KINDS)[number];
export const PAGE_SIZE = 50;
export const MAX_BULK = 200;

type Source = {
  table: PgTable;
  id: AnyPgColumn;
  title: AnyPgColumn;
  detail: AnyPgColumn | SQL;
  owner: AnyPgColumn | SQL;
  changed: AnyPgColumn;
  entity: string;
  /** Null when there is nothing to open. */
  href: SQL<string | null>;
  where?: SQL;
  /** Personal records: who they belong to and, if they can be shared, whether they are. */
  personal?: { ownerId: AnyPgColumn; visibility?: AnyPgColumn };
};

const none = sql<string | null>`null::text`;
const path = (base: string, column: AnyPgColumn) => sql<string>`${sql.raw(`'${base}'`)} || ${column}`;
const texts = { table: documents, id: documents.id, title: documents.title, owner: documents.ownerName, changed: documents.updatedAt, personal: { ownerId: documents.ownerId, visibility: documents.visibility } };

const SOURCES: Record<ContentKind, Source> = {
  tasks: { table: tasks, id: tasks.id, title: tasks.title, detail: tasks.ref, owner: tasks.createdByName, changed: tasks.updatedAt, entity: "task", href: path("/tasks?open=", tasks.id) },
  notes: { ...texts, detail: none, entity: "note", href: path("/notes/", documents.id), where: eq(documents.kind, "note") },
  documents: { ...texts, detail: documents.folder, entity: "document", href: path("/documents/", documents.id), where: ne(documents.kind, "note") },
  sheets: { table: sheets, id: sheets.id, title: sheets.title, detail: sheets.description, owner: sheets.ownerName, changed: sheets.updatedAt, entity: "sheet", href: path("/sheets/", sheets.id), personal: { ownerId: sheets.ownerId, visibility: sheets.visibility } },
  files: { table: files, id: files.id, title: files.name, detail: files.mimeType, owner: files.ownerName, changed: files.createdAt, entity: "file", href: path("/api/files/", files.key), where: eq(files.listed, true) },
  runbooks: { table: runbooks, id: runbooks.id, title: runbooks.title, detail: runbooks.category, owner: sql`(select ${users.name} from ${users} where ${users.id} = ${runbooks.authorId})`, changed: runbooks.updatedAt, entity: "runbook", href: path("/runbooks/", runbooks.slug) },
  services: { table: services, id: services.id, title: services.name, detail: services.tier, owner: services.ownerTeam, changed: services.updatedAt, entity: "service", href: path("/services/", services.slug) },
  incidents: { table: incidents, id: incidents.id, title: incidents.title, detail: incidents.ref, owner: sql`(select ${users.name} from ${users} where ${users.id} = ${incidents.commanderId})`, changed: incidents.updatedAt, entity: "incident", href: path("/incidents/", incidents.id) },
  changes: { table: changes, id: changes.id, title: changes.title, detail: changes.ref, owner: sql`(select ${users.name} from ${users} where ${users.id} = ${changes.requesterId})`, changed: changes.updatedAt, entity: "change", href: path("/changes/", changes.id) },
  alerts: { table: alerts, id: alerts.id, title: alerts.title, detail: alerts.source, owner: none, changed: alerts.lastReceivedAt, entity: "alert", href: path("/alerts?focus=", alerts.id) },
  reminders: { table: reminders, id: reminders.id, title: reminders.title, detail: none, owner: sql`(select ${users.name} from ${users} where ${users.id} = ${reminders.userId})`, changed: reminders.createdAt, entity: "reminder", href: none, personal: { ownerId: reminders.userId } },
};

/** Another person's private record. An owner whose account is gone has no secrets left to keep. */
function hiddenFrom(source: Source, userId: number): SQL<boolean> {
  if (!source.personal) return sql`false`;
  const { ownerId, visibility } = source.personal;
  return sql`(${ownerId} is not null and ${ownerId} <> ${userId}${visibility ? sql` and ${visibility} <> 'team'` : sql``})`;
}

export type ContentRow = { id: number; title: string | null; detail: string | null; owner: string | null; changed: Date; visibility: Visibility | null; href: string | null };

export async function listContent(kind: ContentKind, userId: number, { q, page = 1 }: { q?: string; page?: number } = {}): Promise<{ rows: ContentRow[]; total: number }> {
  const source = SOURCES[kind];
  const hidden = hiddenFrom(source, userId);
  // A search over hidden titles would reveal them one guess at a time.
  const where = and(source.where, q?.trim() ? and(not(hidden), ilike(source.title, `%${q.trim().replace(/[\\%_]/g, "\\$&")}%`)) : undefined);
  const open = (value: AnyPgColumn | SQL) => sql<string | null>`case when ${hidden} then null else ${value} end`;
  const [rows, [totals]] = await Promise.all([
    db
      .select({ id: source.id, title: open(source.title), detail: open(source.detail), owner: sql<string | null>`${source.owner}`, changed: source.changed, visibility: source.personal?.visibility ?? none, href: open(source.href) })
      .from(source.table)
      .where(where)
      .orderBy(desc(source.changed), desc(source.id))
      .limit(PAGE_SIZE)
      .offset((Math.max(1, page) - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(source.table).where(where),
  ]);
  return { rows: rows as ContentRow[], total: totals?.total ?? 0 };
}

export async function countContent(): Promise<Record<ContentKind, number>> {
  const counts = await Promise.all(CONTENT_KINDS.map(async (kind) => (await db.select({ total: count() }).from(SOURCES[kind].table).where(SOURCES[kind].where))[0]?.total ?? 0));
  return Object.fromEntries(CONTENT_KINDS.map((kind, index) => [kind, counts[index]])) as Record<ContentKind, number>;
}

type Gone = { id: number; title: string | null; owner: string | null; entity: string };

export async function deleteContent(kind: ContentKind, ids: number[], userId: number): Promise<Gone[]> {
  const source = SOURCES[kind];
  const found = await db
    .select({ id: source.id, title: sql<string | null>`case when ${hiddenFrom(source, userId)} then null else ${source.title} end`, owner: sql<string | null>`${source.owner}` })
    .from(source.table)
    .where(and(source.where, inArray(source.id, ids)));
  if (found.length === 0) return [];
  await db.delete(source.table).where(inArray(source.id, found.map((row) => row.id as number)));
  return found.map((row) => ({ ...row, id: row.id as number, entity: source.entity }));
}

export const HAND_OVER = ["notes", "documents", "sheets"] as const satisfies readonly ContentKind[];

/**
 * Changes who owns shared records and who sees them. Private records of other
 * people are left alone: taking one over would be a way to read it.
 */
export async function reassignContent(kind: (typeof HAND_OVER)[number], ids: number[], user: Pick<SessionUser, "id">, change: { ownerId?: number; visibility?: Visibility }) {
  const table = kind === "sheets" ? sheets : documents;
  const [owner] = change.ownerId ? await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, change.ownerId)) : [];
  if (change.ownerId && !owner) return null;
  const changed = await db
    .update(table)
    .set({ ...(owner ? { ownerId: owner.id, ownerName: owner.name } : {}), ...(change.visibility ? { visibility: change.visibility } : {}) })
    .where(and(kind === "sheets" ? undefined : SOURCES[kind].where, inArray(table.id, ids), or(eq(table.visibility, "team"), eq(table.ownerId, user.id), isNull(table.ownerId))))
    .returning({ id: table.id, title: table.title });
  return { changed, owner: owner?.name ?? null };
}

export async function getStorage() {
  const [row] = (await db.execute(sql`
    select pg_database_size(current_database())::float as database,
      (select coalesce(sum(size), 0)::float from files) + (select coalesce(sum(size), 0)::float from incident_attachments) as uploads`)).rows as { database: number; uploads: number }[];
  return { database: Number(row?.database ?? 0), uploads: Number(row?.uploads ?? 0) };
}
