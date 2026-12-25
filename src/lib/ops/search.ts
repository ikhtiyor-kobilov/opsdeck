import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { alerts, assets, backupJobs, changes, deployments, monitors, slos, documents, files, incidents, runbooks, services, sheetRows, sheets, tasks } from "@/db/schema";
import { visibleTo } from "@/lib/knowledge/access";
import type { SectionKey } from "@/lib/sections";

export type SearchHit = { kind: string; title: string; hint: string | null; href: string };
type Asker = { userId: number; open: ReadonlySet<SectionKey> };

const PER_KIND = 5;

/** One box for everything an engineer might have in hand: a symptom, a tag, a command, a ref. */
export async function searchEverything(q: string, { userId, open }: Asker): Promise<SearchHit[]> {
  const text = q.trim();
  if (text.length < 2) return [];
  const term = `%${text.replace(/[\\%_]/g, "\\$&")}%`;

  // In the order the results are shown. A closed section is not even asked.
  const sources: [SectionKey, () => Promise<SearchHit[]>][] = [
    ["alerts", async () => (await db.select({ id: alerts.id, title: alerts.title, source: alerts.source }).from(alerts).where(sql`${alerts.status} <> 'resolved' and ${alerts.title} ilike ${term}`).orderBy(desc(alerts.id)).limit(PER_KIND)).map((r) => ({ kind: "alert", title: r.title, hint: r.source, href: `/alerts?focus=${r.id}` }))],
    ["incidents", async () => (await db.select({ id: incidents.id, ref: incidents.ref, title: incidents.title }).from(incidents).where(or(ilike(incidents.title, term), ilike(incidents.ref, term))).orderBy(desc(incidents.id)).limit(PER_KIND)).map((r) => ({ kind: "incident", title: r.title, hint: r.ref, href: `/incidents/${r.id}` }))],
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
    ["services", async () => (await db.select({ slug: services.slug, name: services.name, team: services.ownerTeam }).from(services).where(or(ilike(services.name, term), ilike(services.slug, term))).limit(PER_KIND)).map((r) => ({ kind: "service", title: r.name, hint: r.team, href: `/services/${r.slug}` }))],
    ["monitors", async () => (await db.select({ id: monitors.id, name: monitors.name, target: monitors.target }).from(monitors).where(or(ilike(monitors.name, term), ilike(monitors.target, term))).orderBy(monitors.name).limit(PER_KIND)).map((r) => ({ kind: "monitor", title: r.name, hint: r.target || null, href: `/monitors/${r.id}` }))],
    ["assets", async () => (await db.select({ id: assets.id, name: assets.name, os: assets.os }).from(assets).where(or(ilike(assets.name, term), ilike(assets.serial, term), sql`array_to_string(${assets.addresses}, ' ') ilike ${term}`, sql`lower(${text}) = any(${assets.tags})`)).orderBy(assets.name).limit(PER_KIND)).map((r) => ({ kind: "asset", title: r.name, hint: r.os, href: `/assets/${r.id}` }))],
    ["slos", async () => (await db.select({ id: slos.id, name: slos.name, service: services.name }).from(slos).innerJoin(services, eq(services.id, slos.serviceId)).where(or(ilike(slos.name, term), ilike(services.name, term))).limit(PER_KIND)).map((r) => ({ kind: "slo", title: r.name, hint: r.service, href: `/slos/${r.id}` }))],
    ["backups", async () => (await db.select({ id: backupJobs.id, name: backupJobs.name, destination: backupJobs.destination }).from(backupJobs).where(or(ilike(backupJobs.name, term), ilike(backupJobs.destination, term))).limit(PER_KIND)).map((r) => ({ kind: "backup", title: r.name, hint: r.destination, href: `/backups?open=${r.id}#backup-${r.id}` }))],
    // A version or a commit from a log line leads to the service it was rolled out to.
    ["deployments", async () => (await db.select({ version: deployments.version, name: services.name, slug: services.slug }).from(deployments).innerJoin(services, eq(services.id, deployments.serviceId)).where(or(ilike(deployments.version, term), ilike(deployments.commitSha, term))).orderBy(desc(deployments.startedAt)).limit(PER_KIND)).map((r) => ({ kind: "deployment", title: `${r.name} ${r.version}`, hint: null, href: `/deployments?service=${r.slug}` }))],
    ["changes", async () => (await db.select({ id: changes.id, ref: changes.ref, title: changes.title }).from(changes).where(or(ilike(changes.title, term), ilike(changes.ref, term))).orderBy(desc(changes.id)).limit(PER_KIND)).map((r) => ({ kind: "change", title: r.title, hint: r.ref, href: `/changes/${r.id}` }))],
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
