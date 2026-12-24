import { and, asc, desc, eq, getTableColumns, ilike, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { documentRevisions, documents, files, sheetRows, sheets } from "@/db/schema";
import { visibleTo } from "@/lib/knowledge/access";
import { PAPER_KINDS, type PaperKind } from "@/lib/knowledge/options";

const like = (text: string) => `%${text.trim().replace(/[\\%_]/g, "\\$&")}%`;

/* ------------------------------------------------------ notes, documents */

type TextFilter = { q?: string; tag?: string; mine?: boolean; limit?: number };

function textFilters(userId: number, { q, tag, mine }: TextFilter): SQL[] {
  const filters: SQL[] = [visibleTo(documents, userId)];
  if (q?.trim()) filters.push(or(ilike(documents.title, like(q)), ilike(documents.body, like(q)), sql`lower(${q.trim()}) = any(${documents.tags})`)!);
  if (tag) filters.push(sql`${tag} = any(${documents.tags})`);
  if (mine) filters.push(eq(documents.ownerId, userId));
  return filters;
}

export async function listNotes(userId: number, filter: TextFilter = {}) {
  return db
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
    .where(and(eq(documents.kind, "note"), ...textFilters(userId, filter)))
    .orderBy(desc(documents.pinned), desc(documents.updatedAt))
    .limit(filter.limit ?? 200);
}
export type NoteCard = Awaited<ReturnType<typeof listNotes>>[number];

export async function listPapers(userId: number, filter: TextFilter & { kind?: string; folder?: string } = {}) {
  const kind = PAPER_KINDS.find((value) => value === filter.kind);
  return db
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
    .where(and(kind ? eq(documents.kind, kind) : ne(documents.kind, "note"), filter.folder ? eq(documents.folder, filter.folder) : undefined, ...textFilters(userId, filter)))
    .orderBy(desc(documents.pinned), desc(documents.updatedAt))
    .limit(filter.limit ?? 300);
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
  if (!Number.isInteger(id) || id <= 0) return null;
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

export async function listSheets(userId: number, filter: { q?: string; limit?: number } = {}) {
  return db
    .select({
      ...getTableColumns(sheets),
      rowCount: sql<number>`(select count(*)::int from ${sheetRows} where ${sheetRows.sheetId} = ${sheets}.id)`,
    })
    .from(sheets)
    .where(and(visibleTo(sheets, userId), filter.q?.trim() ? or(ilike(sheets.title, like(filter.q)), ilike(sheets.description, like(filter.q))) : undefined))
    .orderBy(desc(sheets.updatedAt))
    .limit(filter.limit ?? 200);
}

export async function getSheet(id: number) {
  if (!Number.isInteger(id) || id <= 0) return null;
  const [row] = await db.select().from(sheets).where(eq(sheets.id, id)).limit(1);
  return row ?? null;
}

export async function listSheetRows(sheetId: number) {
  return db.select({ id: sheetRows.id, cells: sheetRows.cells }).from(sheetRows).where(eq(sheetRows.sheetId, sheetId)).orderBy(asc(sheetRows.id));
}

/* ----------------------------------------------------------------- files */

const { data: _bytes, ...fileFacts } = getTableColumns(files);

export async function listFiles(filter: { q?: string; type?: string; limit?: number } = {}) {
  const filters: SQL[] = [eq(files.listed, true)];
  if (filter.q?.trim()) filters.push(ilike(files.name, like(filter.q)));
  if (filter.type === "image") filters.push(ilike(files.mimeType, "image/%"));
  if (filter.type === "other") filters.push(sql`${files.mimeType} not ilike 'image/%'`);
  return db.select(fileFacts).from(files).where(and(...filters)).orderBy(desc(files.createdAt)).limit(filter.limit ?? 300);
}

export async function getFile(key: string) {
  const [row] = await db.select().from(files).where(eq(files.key, key)).limit(1);
  return row ?? null;
}
