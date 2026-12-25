import { lt } from "drizzle-orm";
import { db } from "@/db";
import { loginChallenges, rateLimits } from "@/db/schema";
import { createLogger, serializeError } from "@/lib/logger";
import { releaseSuppressed } from "@/lib/ops/alerts";
import { sweepBackups } from "@/lib/ops/backups";
import { sweepMonitorAlerts } from "@/lib/ops/monitors";
import { sweepHandoffs } from "@/lib/ops/oncall-store";
import { runEscalations } from "@/lib/ops/paging";
import { sweepSloAlerts } from "@/lib/ops/slos";
import { sweepOverdueTasks } from "@/lib/ops/tasks";

const log = createLogger("sweeps");
let running = false;

const JOBS: [string, () => Promise<unknown>][] = [
  ["hand over shifts", () => sweepHandoffs()],
  ["watch certificates", () => sweepMonitorAlerts()],
  ["watch error budgets", () => sweepSloAlerts()],
  ["watch backups", () => sweepBackups()],
  ["release suppressed alerts", () => releaseSuppressed()],
  ["escalate alerts", () => runEscalations()],
  ["tell people about overdue tasks", () => sweepOverdueTasks()],
  ["prune login state", async () => {
    const now = new Date();
    await db.delete(rateLimits).where(lt(rateLimits.resetAt, now));
    await db.delete(loginChallenges).where(lt(loginChallenges.expiresAt, now));
  }],
];

/**
 * One pass of the housekeeping, called every sweep interval on the
 * leader. Jobs are isolated: a failing one is logged and the rest still run.
 */
export async function runOpsSweeps() {
  if (running) return;
  running = true;
  try {
    for (const [name, job] of JOBS) {
      try {
        await job();
      } catch (error) {
        log.error(`${name} failed`, { err: serializeError(error) });
      }
    }
  } finally {
    running = false;
  }
}
