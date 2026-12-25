import type { BackupHealth } from "@/lib/ops/options";

const HOUR_MS = 3_600_000;

export type BackupFacts = {
  active: boolean;
  rpoHours: number;
  restoreTestDays: number;
  restoreTestedAt: Date | null;
  lastSuccessAt: Date | null;
  createdAt: Date;
  lastRunOk: boolean | null;
};

/**
 * A failed run is worse than a late one only until the next good copy. A job that
 * has never reported counts as overdue once it is older than its own objective,
 * otherwise a script that was never installed would stay "waiting" for ever.
 */
export function backupHealth(job: BackupFacts, now = new Date()): BackupHealth {
  const limit = job.rpoHours * HOUR_MS;
  if (job.lastRunOk === false) return "failed";
  if (now.getTime() - (job.lastSuccessAt ?? job.createdAt).getTime() > limit) return "overdue";
  if (!job.lastSuccessAt) return "waiting";
  const tested = job.restoreTestedAt ?? job.createdAt;
  return now.getTime() - tested.getTime() > job.restoreTestDays * 24 * HOUR_MS ? "untested" : "ok";
}

export const BACKUP_ORDER: BackupHealth[] = ["failed", "overdue", "untested", "waiting", "ok"];

/** The 3-2-1-1-0 points this job can answer for itself. */
export function backupChecks(job: { offsite: boolean; encrypted: boolean; immutable: boolean; restoreTestedAt: Date | null; restoreTestDays: number }, now = new Date()) {
  const tested = job.restoreTestedAt !== null && now.getTime() - job.restoreTestedAt.getTime() <= job.restoreTestDays * 24 * HOUR_MS;
  return { offsite: job.offsite, encrypted: job.encrypted, immutable: job.immutable, tested };
}

/** A copy that is suddenly much smaller than the last ones is usually an empty dump that exited with 0. */
export function suspiciousSize(size: number | null, previous: number[]): boolean {
  if (size === null || previous.length < 3) return false;
  const sorted = [...previous].sort((a, b) => a - b);
  return size < sorted[sorted.length >> 1]! / 2;
}
