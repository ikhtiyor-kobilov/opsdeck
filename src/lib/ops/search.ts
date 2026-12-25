import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { documents, files, runbooks, sheetRows, sheets, tasks } from "@/db/schema";
import { visibleTo } from "@/lib/knowledge/access";
import type { SectionKey } from "@/lib/sections";

export type SearchHit = { kind: string; title: string; hint: string | null; href: string };
type Asker = { userId: number; open: ReadonlySet<SectionKey> };

const PER_KIND = 5;

/** One box for everything written down: a title, a tag, a command in a text, a cell of a table. */
export async function searchEverything(q: string, { userId, open }: Asker): Promise<SearchHit[]> {
  const text = q.trim();
  if (text.length < 2) return [];
  const term = `%${text.replace(/[\\%_]/g, "\\$&")}%`;

  // In the order the results are shown. A closed section is not even asked.
  const sources: [SectionKey, () => Promise<SearchHit[]>][] = [
    ["runbooks", async () => (await db.select({ slug: runbooks.slug, title: runbooks.title, category: runbooks.category }).from(runbooks).where(or(ilike(runbooks.title, term), ilike(runbooks.body, term), sql`lower(${text}) = any(${runbooks.tags})`)).orderBy(sql`(${runbooks.title} ilike ${term}) desc`, desc(runbooks.updatedAt)).limit(PER_KIND)).map((r) => ({ kind: "runbook", title: r.title, hint: r.category, href: `/runbooks/${r.slug}` }))],
    ["documents", () => searchTexts("document")],
    ["notes", () => searchTexts("note")],
    ["tasks", async () => (await db.select({ id: tasks.id, ref: tasks.ref, title: tasks.title }).from(tasks).where(or(ilike(tasks.title, term), ilike(tasks.ref, term), ilike(tasks.externalRef, term))).orderBy(desc(tasks.id)).limit(PER_KIND)).map((r) => ({ kind: "task", title: r.title, hint: r.ref, href: `/tasks?open=${r.id}` }))],
    ["sheets", async () => {
      // A table is found by its name or by what is written in its cells.
      const inCells = sql`exists (select 1 from ${sheetRows} where ${sheetRows.sheetId} = ${sheets}.id and exists (select 1 from jsonb_each_text(${sheetRows.cells}) cell where cell.value ilike ${term}))`;
      const rows = await db.select({ id: sheets.id, title: sheets.title, description: sheets.description }).from(sheets).where(and(visibleTo(sheets, userId), or(ilike(sheets.title, term), inCells))).orderBy(sql`(${sheets.title} ilike ${term}) desc`, desc(sheets.updatedAt)).limit(PER_KIND);
      return rows.map((r) => ({ kind: "sheet", title: r.title, hint: r.description, href: `/sheets/${r.id}` }));
    }],
    ["files", async () => (await db.select({ key: files.key, name: files.name, owner: files.ownerName }).from(files).where(and(eq(files.listed, true), ilike(files.name, term))).orderBy(desc(files.id)).limit(PER_KIND)).map((r) => ({ kind: "file", title: r.name, hint: r.owner, href: `/files?q=${encodeURIComponent(r.name)}` }))],
  ];

  async function searchTexts(kind: "note" | "document"): Promise<SearchHit[]> {
    const rows = await db
      .select({ id: documents.id, title: documents.title, folder: documents.folder })
      .from(documents)
      .where(and(kind === "note" ? sql`${documents.kind} = 'note'` : sql`${documents.kind} <> 'note'`, visibleTo(documents, userId), or(ilike(documents.title, term), ilike(documents.body, term), sql`lower(${text}) = any(${documents.tags})`)))
      .orderBy(sql`(${documents.title} ilike ${term}) desc`, desc(documents.updatedAt))
      .limit(PER_KIND);
    return rows.map((r) => ({ kind, title: r.title, hint: r.folder, href: `/${kind}s/${r.id}` }));
  }

  return (await Promise.all(sources.filter(([section]) => open.has(section)).map(([, search]) => search()))).flat();
}
