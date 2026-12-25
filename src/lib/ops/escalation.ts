import type { EscalationPolicy, EscalationStep } from "@/db/schema";

const RANK = { critical: 3, warning: 2, info: 1 } as const;
export type AlertSeverity = keyof typeof RANK;

/**
 * Used when no policy matches. Nobody is on duty here, so everybody who can take
 * an alert hears about it at once, also in a team of one; administrators are
 * told again if it is still open after a quarter of an hour.
 */
export const FALLBACK_STEPS: EscalationStep[] = [
  { delayMinutes: 0, target: "role:operator" },
  { delayMinutes: 0, target: "role:editor" },
  { delayMinutes: 0, target: "role:admin" },
  { delayMinutes: 0, target: "channel" },
  { delayMinutes: 15, target: "role:admin" },
];

export function meetsSeverity(severity: AlertSeverity, minimum: AlertSeverity): boolean {
  return RANK[severity] >= RANK[minimum];
}

type PolicyLike = Pick<EscalationPolicy, "serviceId" | "steps" | "minSeverity" | "active">;

/** Used for a service with an on-call schedule and no policy of its own: the person on duty twice, then everybody who can help. */
export function onCallSteps(scheduleId: number): EscalationStep[] {
  return [
    { delayMinutes: 0, target: `schedule:${scheduleId}` },
    { delayMinutes: 5, target: `schedule:${scheduleId}` },
    { delayMinutes: 10, target: "role:operator" },
    { delayMinutes: 10, target: "channel" },
    { delayMinutes: 15, target: "role:admin" },
  ];
}

/**
 * Steps that apply to an alert. A policy for the alert's own service beats the
 * on-call schedule of that service, which beats the workspace default. An empty list means "do not page", which happens when the
 * matching policy sets a higher minimum severity.
 */
export function stepsFor(alert: { severity: AlertSeverity; serviceId: number | null }, policies: PolicyLike[], scheduleId: number | null = null): EscalationStep[] {
  const active = policies.filter((p) => p.active && p.steps.length > 0);
  const own = alert.serviceId !== null ? active.find((p) => p.serviceId === alert.serviceId) : undefined;
  if (!own && scheduleId !== null) return alert.severity === "info" ? [] : onCallSteps(scheduleId);
  const policy = own ?? active.find((p) => p.serviceId === null);
  if (!policy) return alert.severity === "info" ? [] : FALLBACK_STEPS;
  if (!meetsSeverity(alert.severity, policy.minSeverity)) return [];
  return [...policy.steps].sort((a, b) => a.delayMinutes - b.delayMinutes);
}

/** Steps that are due but not yet fired. `level` counts steps already fired. */
export function dueSteps(steps: EscalationStep[], level: number, firingSince: Date, now: Date): EscalationStep[] {
  const minutes = (now.getTime() - firingSince.getTime()) / 60_000;
  const due: EscalationStep[] = [];
  for (let i = level; i < steps.length; i += 1) {
    if (steps[i]!.delayMinutes > minutes) break;
    due.push(steps[i]!);
  }
  return due;
}

export type Target =
  | { type: "role"; role: string }
  | { type: "user"; userId: number }
  | { type: "schedule"; scheduleId: number }
  | { type: "channel" };

export function parseTarget(raw: string): Target | null {
  if (raw === "channel") return { type: "channel" };
  const [type, ...rest] = raw.split(":");
  const value = rest.join(":").trim();
  if (!value) return null;
  if (type === "role") return { type, role: value };
  if (type === "user" && /^\d+$/.test(value)) return { type, userId: Number(value) };
  if (type === "schedule" && /^\d+$/.test(value)) return { type, scheduleId: Number(value) };
  return null;
}
