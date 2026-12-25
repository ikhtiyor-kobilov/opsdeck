import type { ServiceStatusKey } from "@/lib/utils";

/**
 * The status a service really has. A person can declare one by hand, but open
 * incidents, failing monitors and critical alerts count as well: the board must
 * not say "operational" while somebody is being paged.
 */

const WEIGHT: Record<ServiceStatusKey, number> = { operational: 0, maintenance: 1, degraded: 2, partial_outage: 3, major_outage: 4 };

export type HealthSigns = {
  declared: ServiceStatusKey;
  /** Severities of the open incidents. */
  incidents: string[];
  monitorsDown: number;
  monitorsTotal: number;
  /** Critical and not suppressed. */
  criticalAlerts: number;
  /** A change on this service is being carried out right now. */
  inMaintenance: boolean;
};

export type HealthReason = "declared" | "incident" | "monitor" | "alert" | "maintenance";
export type ServiceHealth = { status: ServiceStatusKey; reason: HealthReason | null };

const FROM_INCIDENT: Record<string, ServiceStatusKey> = { sev1: "major_outage", sev2: "partial_outage", sev3: "degraded" };

export function serviceHealth(signs: HealthSigns): ServiceHealth {
  const found: ServiceHealth[] = [];
  if (signs.declared !== "operational") found.push({ status: signs.declared, reason: "declared" });
  for (const severity of signs.incidents) if (FROM_INCIDENT[severity]) found.push({ status: FROM_INCIDENT[severity], reason: "incident" });
  // Failing checks during announced work are the work.
  if (signs.inMaintenance) found.push({ status: "maintenance", reason: "maintenance" });
  else {
    if (signs.monitorsDown > 0) found.push({ status: signs.monitorsDown === signs.monitorsTotal ? "major_outage" : "partial_outage", reason: "monitor" });
    if (signs.criticalAlerts > 0) found.push({ status: "degraded", reason: "alert" });
  }
  return found.reduce<ServiceHealth>((worst, next) => (WEIGHT[next.status] > WEIGHT[worst.status] ? next : worst), { status: "operational", reason: null });
}

type Edge = { serviceId: number; dependsOnId: number };

/** Everything reachable from a service in one direction, nearest first. Safe on loops. */
function reach(start: number, next: (id: number) => number[]): number[] {
  const seen = new Set([start]);
  const queue = [start];
  for (let i = 0; i < queue.length; i += 1) for (const id of next(queue[i]!)) {
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(id);
  }
  return queue.slice(1);
}

/** Who breaks when this service breaks. */
export const dependentsOf = (id: number, edges: Edge[]) => reach(id, (at) => edges.filter((edge) => edge.dependsOnId === at).map((edge) => edge.serviceId));
/** What this service cannot work without, directly or through others. */
export const dependenciesOf = (id: number, edges: Edge[]) => reach(id, (at) => edges.filter((edge) => edge.serviceId === at).map((edge) => edge.dependsOnId));

/** The deepest dependency in trouble: the likely origin when several services fail at once. */
export function probableCause(id: number, edges: Edge[], troubled: ReadonlySet<number>): number | null {
  return dependenciesOf(id, edges).filter((other) => troubled.has(other)).at(-1) ?? null;
}

/* ------------------------------------------------------------- scorecard */

export const SCORECARD = ["owner", "onCall", "runbook", "monitor", "slo", "dashboard", "logs", "repo", "backup"] as const;
export type ScorecardKey = (typeof SCORECARD)[number];
export type Scorecard = { passed: ScorecardKey[]; missing: ScorecardKey[]; percent: number };

/** Production readiness. Only what can be checked from the records counts, nothing is ticked by hand. */
export function scorecard(facts: Record<ScorecardKey, boolean>): Scorecard {
  const passed = SCORECARD.filter((key) => facts[key]);
  return { passed, missing: SCORECARD.filter((key) => !facts[key]), percent: Math.round((passed.length / SCORECARD.length) * 100) };
}
