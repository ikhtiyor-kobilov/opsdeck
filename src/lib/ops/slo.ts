/**
 * Error budget arithmetic. The alert rules are the multi-window, multi-burn-rate
 * ones of the Google SRE Workbook, chapter "Alerting on SLOs": page when 2 % of
 * the budget is gone in an hour or 5 % in six hours, open a ticket when 10 % is
 * gone in three days. The short window makes the alert clear soon after the fix.
 */

export type Count = { good: number; total: number };
export type BurnRule = { key: string; longMinutes: number; shortMinutes: number; budgetShare: number; severity: "critical" | "warning" };

export const BURN_RULES: BurnRule[] = [
  { key: "fast", longMinutes: 60, shortMinutes: 5, budgetShare: 0.02, severity: "critical" },
  { key: "slow", longMinutes: 360, shortMinutes: 30, budgetShare: 0.05, severity: "critical" },
  { key: "ticket", longMinutes: 4320, shortMinutes: 360, budgetShare: 0.1, severity: "warning" },
];

/** Every window a rule looks at. */
export const BURN_WINDOWS = [...new Set(BURN_RULES.flatMap((rule) => [rule.shortMinutes, rule.longMinutes]))].sort((a, b) => a - b);

/**
 * With one probe a minute a single lost packet is 1.7 % of an hour, which is a
 * burn rate of 17 against 99.9 %. Fewer bad events than this never page.
 */
const MIN_BAD_EVENTS = 3;

const budgetOf = (target: number) => 1 - target / 100;

/** Share of bad events, or null without any events. */
export const errorRate = ({ good, total }: Count) => (total === 0 ? null : (total - good) / total);

/** 1 = the budget lasts exactly for the window, 2 = for half of it. */
export function burnRate(count: Count, target: number): number | null {
  const rate = errorRate(count);
  return rate === null ? null : rate / budgetOf(target);
}

/** A longer window has more budget, so the same share of it burns at a higher rate. */
export function burnThreshold(rule: BurnRule, windowDays: number, target: number): number {
  const rate = (rule.budgetShare * windowDays * 1440) / rule.longMinutes;
  // A loose target cannot burn faster than 1 / budget. A rule beyond that would never fire.
  return Math.min(rate, 0.8 / budgetOf(target));
}

const windowScale = (windowDays: number, observedDays: number) => windowDays / Math.min(windowDays, Math.max(observedDays, 1 / 24));

export type SloStatus = {
  /** Good events in percent. */
  sli: number | null;
  /** Share of the budget that is left. Negative once it is overspent. */
  budgetLeft: number | null;
  /** Bad events that still fit into the budget. */
  badLeft: number;
  burn: { minutes: number; rate: number | null }[];
  firing: BurnRule | null;
  /** Hours until the budget is gone at the pace of the last six hours. */
  exhaustedInHours: number | null;
  state: "no_data" | "healthy" | "at_risk" | "burning" | "exhausted";
};

/**
 * `observedDays` is how long events have been counted. A young SLO is measured
 * against the budget of its whole window at the same traffic; otherwise one lost
 * probe in the first hour would already have "used up" a month.
 */
export function sloStatus(slo: { target: number; windowDays: number }, overall: Count, windows: ReadonlyMap<number, Count>, observedDays = slo.windowDays): SloStatus {
  const of = (minutes: number) => windows.get(minutes) ?? { good: 0, total: 0 };
  const rate = errorRate(overall);
  const budget = budgetOf(slo.target);
  const allowed = overall.total * budget * windowScale(slo.windowDays, observedDays);
  const bad = overall.total - overall.good;
  // Rounded, because 1 - 0.99 is not exactly 0.01 and a budget spent to the last event has to read as spent.
  const budgetLeft = rate === null ? null : Math.round((1 - bad / allowed) * 1e9) / 1e9;
  const firing =
    BURN_RULES.find((rule) => {
      const threshold = burnThreshold(rule, slo.windowDays, slo.target);
      const long = of(rule.longMinutes);
      return long.total - long.good >= MIN_BAD_EVENTS && (burnRate(long, slo.target) ?? 0) >= threshold && (burnRate(of(rule.shortMinutes), slo.target) ?? 0) >= threshold;
    }) ?? null;
  const pace = burnRate(of(360), slo.target);
  const exhaustedInHours = budgetLeft !== null && budgetLeft > 0 && pace && pace > 1 ? (budgetLeft * slo.windowDays * 24) / pace : null;
  return {
    sli: rate === null ? null : (1 - rate) * 100,
    budgetLeft,
    badLeft: Math.floor(allowed - bad + 1e-6),
    burn: BURN_WINDOWS.map((minutes) => ({ minutes, rate: burnRate(of(minutes), slo.target) })),
    firing,
    exhaustedInHours,
    state: budgetLeft === null ? "no_data" : budgetLeft <= 0 ? "exhausted" : firing?.severity === "critical" ? "burning" : firing || budgetLeft < 0.25 ? "at_risk" : "healthy",
  };
}

/** Downtime the target allows over the window, in seconds. */
export const allowedDowntime = (target: number, windowDays: number) => Math.round(budgetOf(target) * windowDays * 86_400);

/** What is left of the budget after each day, for the burn-down line. Days without events keep the level. */
export function burnDown(days: Count[], target: number, windowDays = days.length, observedDays = windowDays): number[] {
  const total = days.reduce((sum, day) => sum + day.total, 0);
  const allowed = total * budgetOf(target) * windowScale(windowDays, observedDays);
  let bad = 0;
  return days.map((day) => {
    bad += day.total - day.good;
    return allowed === 0 ? 1 : 1 - bad / allowed;
  });
}
