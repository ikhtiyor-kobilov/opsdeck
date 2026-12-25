import type { DeploymentStatus } from "@/lib/ops/options";

/** The five DORA metrics over a period. Medians, because one forgotten branch would ruin an average. */

export type DeploymentFact = {
  serviceId: number;
  status: DeploymentStatus;
  startedAt: Date;
  finishedAt: Date | null;
  committedAt: Date | null;
  unplanned: boolean;
  /** Set when the deployment caused an incident. */
  incidentId: number | null;
  incidentResolvedAt: Date | null;
};

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export const deploymentFailed = (row: Pick<DeploymentFact, "status" | "incidentId">) => row.status === "failed" || row.status === "rolled_back" || row.incidentId !== null;

const doneAt = (row: DeploymentFact) => row.finishedAt ?? row.startedAt;
const seconds = (from: Date, to: Date) => (to.getTime() - from.getTime()) / 1000;

export type Dora = {
  total: number;
  failed: number;
  unplanned: number;
  /** Per week. */
  frequency: number;
  leadTime: number | null;
  failRate: number | null;
  recovery: number | null;
  reworkRate: number | null;
};

/**
 * A failed deployment is over when the incident it caused is resolved or, if
 * there was none, with the next good deployment of the same service.
 */
function recoverySeconds(row: DeploymentFact, later: DeploymentFact[]): number | null {
  if (row.incidentId !== null) return row.incidentResolvedAt ? Math.max(0, seconds(doneAt(row), row.incidentResolvedAt)) : null;
  const fix = later.find((next) => next.serviceId === row.serviceId && next.startedAt >= row.startedAt && next !== row && next.status === "succeeded" && next.incidentId === null);
  return fix ? Math.max(0, seconds(doneAt(row), doneAt(fix))) : null;
}

export function computeDora(rows: DeploymentFact[], days: number): Dora {
  const done = rows.filter((row) => row.status !== "in_progress").sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const failed = done.filter(deploymentFailed);
  const present = (value: number | null): value is number => value !== null;
  return {
    total: done.length,
    failed: failed.length,
    unplanned: done.filter((row) => row.unplanned).length,
    frequency: (done.length / days) * 7,
    leadTime: median(done.filter((row) => row.status === "succeeded" && row.committedAt).map((row) => Math.max(0, seconds(row.committedAt!, doneAt(row))))),
    failRate: done.length ? failed.length / done.length : null,
    recovery: median(failed.map((row) => recoverySeconds(row, done)).filter(present)),
    reworkRate: done.length ? done.filter((row) => row.unplanned).length / done.length : null,
  };
}
