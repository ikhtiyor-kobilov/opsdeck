import { and, asc, count, desc, eq, getTableColumns, ilike, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { documentRevisions, documents, files, sheetRows, sheets } from "@/db/schema";
import { visibleTo } from "@/lib/knowledge/access";
import { PAPER_KINDS, type PaperKind } from "@/lib/knowledge/options";
import { paged, type Slice } from "@/lib/paging";
import { isId } from "@/lib/utils";

const like = (text: string) => `%${text.trim().replace(/[\\%_]/g, "\\$&")}%`;

/* ------------------------------------------------------ notes, documents */

type TextFilter = { q?: string; tag?: string; mine?: boolean };

function textFilters(userId: number, { q, tag, mine }: TextFilter): SQL[] {
  const filters: SQL[] = [visibleTo(documents, userId)];
  if (q?.trim()) filters.push(or(ilike(documents.title, like(q)), ilike(documents.body, like(q)), sql`lower(${q.trim()}) = any(${documents.tags})`)!);
  if (tag) filters.push(sql`${tag} = any(${documents.tags})`);
  if (mine) filters.push(eq(documents.ownerId, userId));
  return filters;
}

export async function listNotes(userId: number, filter: TextFilter = {}, slice: Slice = {}) {
  const where = and(eq(documents.kind, "note"), ...textFilters(userId, filter));
  return paged(slice, db.select({ total: count() }).from(documents).where(where), (limit, offset) => db
    .select({
      id: documents.id,
      title: documents.title,
      // Cards show the start of a note, not all of it.
      body: sql<string>`left(${documents.body}, 700)`,
      tags: documents.tags,
      visibility: documents.visibility,
      pinned: documents.pinned,
      ownerId: documents.ownerId,
      ownerName: documents.ownerName,
      updatedAt: documents.updatedAt,
    })
    .from(documents)
    .where(where)
    .orderBy(desc(documents.pinned), desc(documents.updatedAt), desc(documents.id))
    .limit(limit)
    .offset(offset));
}
export type NoteCard = Awaited<ReturnType<typeof listNotes>>["rows"][number];

/** Every tag on the notes this person can see, not only on the page they are looking at. */
export async function listNoteTags(userId: number): Promise<string[]> {
  const rows = await db
    .selectDistinct({ tag: sql<string>`unnest(${documents.tags})` })
    .from(documents)
    .where(and(eq(documents.kind, "note"), visibleTo(documents, userId)));
  return rows.map((row) => row.tag).sort();
}

export async function listPapers(userId: number, filter: TextFilter & { kind?: string; folder?: string } = {}, slice: Slice = {}) {
  const kind = PAPER_KINDS.find((value) => value === filter.kind);
  const where = and(kind ? eq(documents.kind, kind) : ne(documents.kind, "note"), filter.folder ? eq(documents.folder, filter.folder) : undefined, ...textFilters(userId, filter));
  return paged(slice, db.select({ total: count() }).from(documents).where(where), (limit, offset) => db
    .select({
      id: documents.id,
      kind: sql<PaperKind>`${documents.kind}`,
      title: documents.title,
      folder: documents.folder,
      tags: documents.tags,
      visibility: documents.visibility,
      pinned: documents.pinned,
      ownerName: documents.ownerName,
      updatedByName: documents.updatedByName,
      updatedAt: documents.updatedAt,
    })
    .from(documents)
    .where(where)
    .orderBy(desc(documents.pinned), desc(documents.updatedAt), desc(documents.id))
    .limit(limit)
    .offset(offset));
}

export async function listFolders(userId: number): Promise<string[]> {
  const rows = await db
    .selectDistinct({ folder: documents.folder })
    .from(documents)
    .where(and(isNotNull(documents.folder), visibleTo(documents, userId)))
    .orderBy(asc(documents.folder));
  return rows.map((row) => row.folder!);
}

export async function getText(id: number, section: "notes" | "documents") {
  if (!isId(id)) return null;
  const [row] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), section === "notes" ? eq(documents.kind, "note") : ne(documents.kind, "note")))
    .limit(1);
  return row ?? null;
}

export async function listRevisions(documentId: number) {
  return db
    .select({ id: documentRevisions.id, version: documentRevisions.version, editorName: documentRevisions.editorName, createdAt: documentRevisions.createdAt })
    .from(documentRevisions)
    .where(eq(documentRevisions.documentId, documentId))
    .orderBy(desc(documentRevisions.version))
    .limit(30);
}

export async function getRevision(documentId: number, version: number) {
  if (!Number.isInteger(version)) return null;
  const [row] = await db
    .select()
    .from(documentRevisions)
    .where(and(eq(documentRevisions.documentId, documentId), eq(documentRevisions.version, version)))
    .limit(1);
  return row ?? null;
}

/* ---------------------------------------------------------------- tables */

export async function listSheets(userId: number, filter: { q?: string } = {}, slice: Slice = {}) {
  const where = and(visibleTo(sheets, userId), filter.q?.trim() ? or(ilike(sheets.title, like(filter.q)), ilike(sheets.description, like(filter.q))) : undefined);
  return paged(slice, db.select({ total: count() }).from(sheets).where(where), (limit, offset) => db
    .select({
      ...getTableColumns(sheets),
      rowCount: sql<number>`(select count(*)::int from ${sheetRows} where ${sheetRows.sheetId} = ${sheets}.id)`,
    })
    .from(sheets)
    .where(where)
    .orderBy(desc(sheets.updatedAt), desc(sheets.id))
    .limit(limit)
    .offset(offset));
}

export async function getSheet(id: number) {
  if (!isId(id)) return null;
  const [row] = await db.select().from(sheets).where(eq(sheets.id, id)).limit(1);
  return row ?? null;
}

export async function listSheetRows(sheetId: number) {
  return db.select({ id: sheetRows.id, cells: sheetRows.cells }).from(sheetRows).where(eq(sheetRows.sheetId, sheetId)).orderBy(asc(sheetRows.id));
}

/* ----------------------------------------------------------------- files */

const { data: _bytes, ...fileFacts } = getTableColumns(files);

export async function listFiles(filter: { q?: string; type?: string } = {}, slice: Slice = {}) {
  const filters: SQL[] = [eq(files.listed, true)];
  if (filter.q?.trim()) filters.push(ilike(files.name, like(filter.q)));
  if (filter.type === "image") filters.push(ilike(files.mimeType, "image/%"));
  if (filter.type === "other") filters.push(sql`${files.mimeType} not ilike 'image/%'`);
  const where = and(...filters);
  return paged(slice, db.select({ total: count() }).from(files).where(where), (limit, offset) => db.select(fileFacts).from(files).where(where).orderBy(desc(files.createdAt), desc(files.id)).limit(limit).offset(offset));
}

export async function getFile(key: string) {
  const [row] = await db.select().from(files).where(eq(files.key, key)).limit(1);
  return row ?? null;
}
