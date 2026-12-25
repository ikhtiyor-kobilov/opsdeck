import { createHash } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { assets, backupJobs, backupRuns, runbooks, services, type BackupJob } from "@/db/schema";
import { clearOwnAlertsExcept, syncAlert } from "@/lib/ops/alerts";
import { BACKUP_ORDER, backupHealth, suspiciousSize } from "@/lib/ops/backup-rules";
import type { BackupHealth } from "@/lib/ops/options";
import { newToken } from "@/lib/security";
import { formatBytes } from "@/lib/utils";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export function newBackupToken() {
  const token = `odb_${newToken(20)}`;
  return { token, hash: hash(token) };
}

/** Looked up before anything is written, so a guessed token leaves no trace in the database. */
export async function backupJobOf(token: string): Promise<number | null> {
  const [job] = await db.select({ id: backupJobs.id }).from(backupJobs).where(and(eq(backupJobs.tokenHash, hash(token)), eq(backupJobs.active, true))).limit(1);
  return job?.id ?? null;
}

export type BackupReport = { ok: boolean; sizeBytes: number | null; durationSeconds: number | null; message: string | null };

/** What a backup script says about its run. Null when no job has this token. */
export async function reportBackup(token: string, report: BackupReport): Promise<{ job: string; health: BackupHealth } | null> {
  const [job] = await db.select().from(backupJobs).where(and(eq(backupJobs.tokenHash, hash(token)), eq(backupJobs.active, true))).limit(1);
  if (!job) return null;
  const previous = await db.select({ size: backupRuns.sizeBytes }).from(backupRuns).where(and(eq(backupRuns.jobId, job.id), eq(backupRuns.ok, true))).orderBy(desc(backupRuns.at)).limit(7);
  const shrunk = report.ok && suspiciousSize(report.sizeBytes, previous.map((run) => run.size).filter((size) => size !== null));
  const ok = report.ok && !shrunk;
  const message = shrunk ? `The copy is less than half of its usual size: ${formatBytes(report.sizeBytes!)}${report.message ? `. ${report.message}` : ""}` : report.message;
  await db.transaction(async (tx) => {
    await tx.insert(backupRuns).values({ jobId: job.id, ok, sizeBytes: report.sizeBytes, durationSeconds: report.durationSeconds, message });
    if (ok) await tx.update(backupJobs).set({ lastSuccessAt: new Date() }).where(eq(backupJobs.id, job.id));
  });
  const [updated] = await db.select().from(backupJobs).where(eq(backupJobs.id, job.id));
  return { job: job.name, health: await judge(updated!, { ok, message }) };
}

const TITLES: Record<Exclude<BackupHealth, "ok" | "waiting">, (name: string) => string> = {
  failed: (name) => `Backup ${name} failed`,
  overdue: (name) => `Backup ${name} is overdue`,
  untested: (name) => `Backup ${name} has not been restored lately`,
};

async function judge(job: BackupJob, lastRun: { ok: boolean; message: string | null } | null): Promise<BackupHealth> {
  const health = backupHealth({ ...job, lastRunOk: lastRun?.ok ?? null });
  if (health !== job.health) await db.update(backupJobs).set({ health }).where(eq(backupJobs.id, job.id));
  const troubled = job.active && health !== "ok" && health !== "waiting";
  await syncAlert(
    "backup",
    job.id,
    troubled
      ? {
          title: TITLES[health](job.name),
          description: health === "failed" ? (lastRun?.message ?? null) : health === "overdue" ? job.lastSuccessAt ? `Last good copy: ${job.lastSuccessAt.toISOString().slice(0, 16).replace("T", " ")} UTC. RPO: ${job.rpoHours} h.` : `There is no good copy yet. RPO: ${job.rpoHours} h.` : `Restore test every ${job.restoreTestDays} days.`,
          // An old restore test is work for this week, not for tonight.
          severity: health === "untested" ? "info" : job.severity,
          serviceId: job.serviceId,
          labels: { backup: job.name },
        }
      : null,
  );
  return health;
}

/** The latest run of every job, joined in one pass over the index. */
const latestRun = sql`left join lateral (select ok, message, size_bytes, duration_seconds, at from backup_runs where job_id = j.id order by at desc limit 1) r on true`;

export async function sweepBackups() {
  const result = await db.execute(sql`select j.id, r.ok, r.message from backup_jobs j ${latestRun} where j.active`);
  const last = new Map((result.rows as { id: number; ok: boolean | null; message: string | null }[]).map((row) => [row.id, row.ok === null ? null : { ok: row.ok, message: row.message }]));
  const jobs = await db.select().from(backupJobs).where(eq(backupJobs.active, true));
  const troubled: number[] = [];
  for (const job of jobs) {
    const health = await judge(job, last.get(job.id) ?? null);
    if (health !== "ok" && health !== "waiting") troubled.push(job.id);
  }
  await clearOwnAlertsExcept("backup", troubled);
}

export async function listBackupJobs(filter: { serviceId?: number; assetId?: number } = {}) {
  const [jobs, runs] = await Promise.all([
    db
      .select({
        id: backupJobs.id, name: backupJobs.name, description: backupJobs.description, method: backupJobs.method, destination: backupJobs.destination,
        rpoHours: backupJobs.rpoHours, rtoMinutes: backupJobs.rtoMinutes, retentionDays: backupJobs.retentionDays,
        offsite: backupJobs.offsite, encrypted: backupJobs.encrypted, immutable: backupJobs.immutable,
        restoreTestDays: backupJobs.restoreTestDays, restoreTestedAt: backupJobs.restoreTestedAt, restoreMinutes: backupJobs.restoreMinutes, restoreTestedByName: backupJobs.restoreTestedByName,
        severity: backupJobs.severity, active: backupJobs.active, lastSuccessAt: backupJobs.lastSuccessAt, createdAt: backupJobs.createdAt,
        serviceId: backupJobs.serviceId, serviceName: services.name, serviceSlug: services.slug,
        assetId: backupJobs.assetId, assetName: assets.name,
        runbookId: backupJobs.runbookId, runbookTitle: runbooks.title, runbookSlug: runbooks.slug,
      })
      .from(backupJobs)
      .leftJoin(services, eq(services.id, backupJobs.serviceId))
      .leftJoin(assets, eq(assets.id, backupJobs.assetId))
      .leftJoin(runbooks, eq(runbooks.id, backupJobs.runbookId))
      .where(and(filter.serviceId ? eq(backupJobs.serviceId, filter.serviceId) : undefined, filter.assetId ? eq(backupJobs.assetId, filter.assetId) : undefined))
      .orderBy(asc(backupJobs.name)),
    db.execute(sql`
      select j.id as job_id, r.ok, r.size_bytes::float as size, r.duration_seconds as duration, r.message, r.at from backup_jobs j
      join lateral (select ok, size_bytes, duration_seconds, message, at from backup_runs where job_id = j.id order by at desc limit 14) r on true`),
  ]);
  const byJob = Map.groupBy(
    (runs.rows as { job_id: number; ok: boolean; size: number | null; duration: number | null; message: string | null; at: string | Date }[]).map((run) => ({ ...run, at: new Date(run.at) })),
    (run) => run.job_id,
  );
  return jobs
    .map((job) => {
      const own = (byJob.get(job.id) ?? []).sort((a, b) => b.at.getTime() - a.at.getTime());
      return { ...job, runs: own, health: backupHealth({ ...job, lastRunOk: own[0]?.ok ?? null }) };
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || BACKUP_ORDER.indexOf(a.health) - BACKUP_ORDER.indexOf(b.health));
}
export type BackupRow = Awaited<ReturnType<typeof listBackupJobs>>[number];
