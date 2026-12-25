import { and, asc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { assets, services } from "@/db/schema";
import { ASSET_KINDS, ASSET_STATUSES, ENVIRONMENTS } from "@/lib/ops/options";
import { like, oneOf } from "@/lib/sql";

/** The issues are worked out here and not in SQL, so a list is always read whole. */
const MAX_ASSETS = 10_000;
const PATCH_DAYS = 45;
const SILENT_DAYS = 3;
const SUPPORT_WARN_DAYS = 90;
const DAY_MS = 86_400_000;

export const ASSET_ISSUES = ["support_over", "support_ending", "unpatched", "reboot", "silent", "no_owner", "no_backup"] as const;
export type AssetIssue = (typeof ASSET_ISSUES)[number];

type Facts = { kind: string; status: string; environment: string; supportEndsOn: string | null; patchedAt: Date | null; reportedAt: Date | null; rebootRequired: boolean; ownerTeam: string | null; serviceName: string | null; backups: number };

/** What is wrong with a machine, from its record alone. A retired one has no problems left. */
export function assetIssues(asset: Facts, now = new Date()): AssetIssue[] {
  if (asset.status !== "active") return [];
  const age = (date: Date) => (now.getTime() - date.getTime()) / DAY_MS;
  const issues: AssetIssue[] = [];
  if (asset.supportEndsOn) {
    const left = (Date.parse(`${asset.supportEndsOn}T23:59:59Z`) - now.getTime()) / DAY_MS;
    if (left < 0) issues.push("support_over");
    else if (left < SUPPORT_WARN_DAYS) issues.push("support_ending");
  }
  if (asset.patchedAt && age(asset.patchedAt) > PATCH_DAYS) issues.push("unpatched");
  if (asset.rebootRequired) issues.push("reboot");
  // Only a machine that used to report can fall silent.
  if (asset.reportedAt && age(asset.reportedAt) > SILENT_DAYS) issues.push("silent");
  if (!asset.ownerTeam && !asset.serviceName) issues.push("no_owner");
  if (asset.kind === "database" && asset.environment === "production" && asset.backups === 0) issues.push("no_backup");
  return issues;
}

const listed = {
  id: assets.id, name: assets.name, kind: assets.kind, status: assets.status, environment: assets.environment, addresses: assets.addresses,
  os: assets.os, cpuCores: assets.cpuCores, memoryMb: assets.memoryMb, diskGb: assets.diskGb, provider: assets.provider, location: assets.location, serial: assets.serial,
  ownerTeam: assets.ownerTeam, tags: assets.tags, notes: assets.notes, supportEndsOn: assets.supportEndsOn, patchedAt: assets.patchedAt, pendingUpdates: assets.pendingUpdates,
  rebootRequired: assets.rebootRequired, reportedAt: assets.reportedAt, updatedAt: assets.updatedAt,
  serviceId: assets.serviceId, serviceName: services.name, serviceSlug: services.slug,
  monitors: sql<number>`(select count(*)::int from monitors m where m.asset_id = ${assets}.id and m.active)`,
  monitorsDown: sql<number>`(select count(*)::int from monitors m where m.asset_id = ${assets}.id and m.active and m.state = 'down')`,
  backups: sql<number>`(select count(*)::int from backup_jobs j where j.asset_id = ${assets}.id and j.active)`,
};

export async function listAssets(filter: { q?: string; kind?: string; environment?: string; status?: string; issue?: string; serviceId?: number; id?: number } = {}) {
  const filters: (SQL | undefined)[] = [];
  const kind = oneOf(filter.kind, ASSET_KINDS);
  const environment = oneOf(filter.environment, ENVIRONMENTS);
  const status = oneOf(filter.status, ASSET_STATUSES);
  if (kind) filters.push(eq(assets.kind, kind));
  if (environment) filters.push(eq(assets.environment, environment));
  if (status) filters.push(eq(assets.status, status));
  else if (filter.status !== "all" && !filter.id) filters.push(sql`${assets.status} <> 'retired'`);
  if (filter.serviceId) filters.push(eq(assets.serviceId, filter.serviceId));
  if (filter.id) filters.push(eq(assets.id, filter.id));
  if (filter.q?.trim()) {
    const term = like(filter.q);
    filters.push(or(ilike(assets.name, term), ilike(assets.os, term), ilike(assets.location, term), ilike(assets.serial, term), sql`array_to_string(${assets.addresses}, ' ') ilike ${term}`, sql`array_to_string(${assets.tags}, ' ') ilike ${term}`));
  }
  const rows = await db.select(listed).from(assets).leftJoin(services, eq(services.id, assets.serviceId)).where(and(...filters)).orderBy(asc(assets.name)).limit(MAX_ASSETS);
  const issue = oneOf(filter.issue, ASSET_ISSUES);
  return rows.map((row) => ({ ...row, issues: assetIssues(row) })).filter((row) => !issue || row.issues.includes(issue));
}
export type AssetRow = Awaited<ReturnType<typeof listAssets>>[number];

/** The same address on two live machines is a typing error or a network problem. Both are worth knowing. */
export async function duplicateAddresses() {
  const result = await db.execute<{ address: string; names: string[] }>(sql`
    select a.address, array_agg(x.name order by x.name) as names from assets x cross join lateral unnest(x.addresses) a(address)
    where x.status <> 'retired' group by a.address having count(distinct x.id) > 1 order by a.address limit 20`);
  return result.rows;
}

export const listAssetOptions = () => db.select({ id: assets.id, name: assets.name }).from(assets).where(sql`${assets.status} <> 'retired'`).orderBy(asc(assets.name));
