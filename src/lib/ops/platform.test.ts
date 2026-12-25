import { describe, expect, it, vi } from "vitest";
import { assetIssues } from "./assets";
import { backupChecks, backupHealth, suspiciousSize } from "./backup-rules";
import { computeDora, median, type DeploymentFact } from "./dora";
import { onCallSteps, parseTarget, stepsFor } from "./escalation";
import { dependenciesOf, dependentsOf, probableCause, scorecard, serviceHealth, type HealthSigns } from "./health";
import { certSeverity, daysLeft, formatPercent, nextStanding, parseHostPort, statusAccepted, targetProblem, uptimePercent } from "./monitor-rules";
import { isBlockedAddress } from "./net-guard";
import { coverageGaps, finalSchedule, hoursPerPerson, onDutyAt, type ScheduleLayer } from "./oncall";
import { monitorSchema, scheduleSchema, sloSchema } from "./platform-validation";
import { layers, planMap } from "./service-map";
import { BURN_RULES, allowedDowntime, burnDown, burnRate, burnThreshold, sloStatus, type Count } from "./slo";

const NOW = new Date("2026-12-25T12:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

describe("monitor rules", () => {
  it("accepts the codes it was given, and everything below 400 otherwise", () => {
    expect([200, 301, 400, 500].map((code) => statusAccepted(code))).toEqual([true, true, false, false]);
    expect([200, 204, 404].map((code) => statusAccepted(code, "200, 404"))).toEqual([true, false, true]);
    expect(statusAccepted(302, "200-399")).toBe(true);
  });
  it("reads host and port, also for IPv6", () => {
    expect(parseHostPort("db-1:5432")).toEqual({ host: "db-1", port: 5432 });
    expect(parseHostPort("[2001:db8::1]:443")).toEqual({ host: "2001:db8::1", port: 443 });
    expect(parseHostPort("example.com", 443)).toEqual({ host: "example.com", port: 443 });
    expect(["db-1", "db-1:0", "db-1:70000", "http://x:1", "a b:1"].map((target) => parseHostPort(target))).toEqual([null, null, null, null, null]);
  });
  it("turns away a target of the wrong shape", () => {
    expect(targetProblem("http", "https://example.com/health")).toBeNull();
    expect(targetProblem("http", "file:///etc/passwd")).not.toBeNull();
    expect(targetProblem("http", "https://root:secret@example.com")).not.toBeNull();
    expect(targetProblem("dns", "_dmarc.example.com")).toBeNull();
    expect(targetProblem("dns", "https://example.com")).not.toBeNull();
    expect(targetProblem("heartbeat", "")).toBeNull();
  });
  it("goes down after enough failures in a row and up after two good checks", () => {
    let standing = nextStanding({ state: "up", streak: 0 }, false, 3);
    expect(standing).toEqual({ state: "up", streak: 1, changed: false });
    standing = nextStanding(standing, false, 3);
    standing = nextStanding(standing, false, 3);
    expect(standing).toEqual({ state: "down", streak: 0, changed: true });
    standing = nextStanding(standing, true, 3);
    expect(standing.state).toBe("down");
    expect(nextStanding(standing, false, 3)).toEqual({ state: "down", streak: 0, changed: false });
    expect(nextStanding(standing, true, 3)).toEqual({ state: "up", streak: 0, changed: true });
  });
  it("forgets a failure that did not repeat", () => {
    expect(nextStanding({ state: "up", streak: 2 }, true, 3)).toEqual({ state: "up", streak: 0, changed: false });
  });
  it("never rounds an outage away", () => {
    expect(formatPercent(uptimePercent(100_000, 1), 3)).toBe("99.999%");
    expect(formatPercent(uptimePercent(1_000_000, 1))).toBe("99.99%");
    expect(formatPercent(uptimePercent(10, 0))).toBe("100%");
    expect(formatPercent(uptimePercent(0, 0))).toBe("–");
  });
  it("grades a certificate by the days it has left", () => {
    const until = (days: number) => new Date(NOW.getTime() + days * 86_400_000 + 1000);
    expect(daysLeft(until(3), NOW)).toBe(3);
    expect([-1, 3, 15, 40].map((days) => certSeverity(until(days), 21, NOW))).toEqual(["critical", "critical", "warning", null]);
  });
});

describe("outbound guard", () => {
  it("refuses a setting it cannot read instead of leaving the network open", async () => {
    for (const wrong of ["10.0.0.0/33", "10.0.0.0/x", "internal", "10.0.0.0/8,nope"]) {
      vi.resetModules();
      vi.stubEnv("OUTBOUND_BLOCKED_NETWORKS", wrong);
      const guard = await import("./net-guard");
      expect(() => guard.loadBlockedNetworks(), wrong).toThrow("is not a network");
    }
    vi.resetModules();
    vi.stubEnv("OUTBOUND_BLOCKED_NETWORKS", "10.20.0.0/16, 2001:db8::/32,192.168.7.1");
    const guard = await import("./net-guard");
    expect(["10.20.3.4", "2001:db8::5", "192.168.7.1"].every(guard.isBlockedAddress)).toBe(true);
    expect(guard.isBlockedAddress("10.21.0.1")).toBe(false);
    vi.unstubAllEnvs();
  });


  it("closes the metadata service and loopback in every spelling", () => {
    const closed = ["169.254.169.254", "::ffff:169.254.169.254", "::ffff:a9fe:a9fe", "0:0:0:0:0:ffff:a9fe:a9fe", "0:0:0:0:0:FFFF:169.254.169.254", "64:ff9b::a9fe:a9fe", "[fe80::1%eth0]", "127.0.0.1", "127.9.9.9", "::1", "0:0:0:0:0:0:0:1", "::ffff:127.0.0.1", "0.0.0.0", "::", "100.100.100.200", "fd00:ec2::254"];
    expect(closed.filter((address) => !isBlockedAddress(address))).toEqual([]);
  });
  it("leaves internal and public networks open", () => {
    expect(["10.0.0.5", "192.168.1.1", "172.16.0.9", "1.1.1.1", "2606:4700::1111", "fd12:3456::1"].filter(isBlockedAddress)).toEqual([]);
  });
});

describe("on-call", () => {
  const layer = (over: Partial<ScheduleLayer> = {}): ScheduleLayer => ({ id: "a", name: "Primary", userIds: [1, 2], startsOn: "2026-12-07", handoff: "09:00", shiftDays: 7, ...over });
  const zone = "Asia/Tashkent";
  const at = (iso: string) => new Date(iso);

  it("hands over on the wall clock of the schedule", () => {
    const shifts = finalSchedule({ timezone: zone, layers: [layer()] }, [], at("2026-12-07T04:00:00Z"), at("2026-12-28T04:00:00Z"));
    expect(shifts.map((shift) => [shift.userId, shift.start.toISOString()])).toEqual([[1, "2026-12-07T04:00:00.000Z"], [2, "2026-12-14T04:00:00.000Z"], [1, "2026-12-21T04:00:00.000Z"]]);
  });
  it("keeps the handoff at nine when the clocks change", () => {
    const shifts = finalSchedule({ timezone: "Europe/Berlin", layers: [layer({ startsOn: "2026-10-19" })] }, [], at("2026-10-19T00:00:00Z"), at("2026-11-02T23:00:00Z"));
    expect(shifts.map((shift) => shift.start.toISOString())).toEqual(["2026-10-19T07:00:00.000Z", "2026-10-26T08:00:00.000Z", "2026-11-02T08:00:00.000Z"]);
  });
  it("covers nothing before the rotation begins", () => {
    const from = at("2026-12-01T00:00:00Z");
    const shifts = finalSchedule({ timezone: zone, layers: [layer()] }, [], from, at("2026-12-08T00:00:00Z"));
    expect(coverageGaps(shifts, from, at("2026-12-08T00:00:00Z"))).toEqual([{ start: from, end: at("2026-12-07T04:00:00Z") }]);
  });
  it("lets a night layer and an override cover the base, in that order", () => {
    const night = layer({ id: "b", userIds: [3], shiftDays: 1, window: { days: [1, 2, 3, 4, 5, 6, 7], from: "22:00", to: "06:00" } });
    const schedule = { timezone: "UTC", layers: [layer({ userIds: [1], handoff: "00:00" }), night] };
    const [from, to] = [at("2026-12-20T00:00:00Z"), at("2026-12-22T00:00:00Z")];
    expect(finalSchedule(schedule, [], from, to).map((shift) => [shift.userId, shift.start.toISOString().slice(8, 13)])).toEqual([[3, "20T00"], [1, "20T06"], [3, "20T22"], [1, "21T06"], [3, "21T22"]]);
    const shifts = finalSchedule(schedule, [{ id: 9, userId: 4, startsAt: at("2026-12-20T20:00:00Z"), endsAt: at("2026-12-21T02:00:00Z") }], from, to);
    expect(onDutyAt(shifts, at("2026-12-20T23:00:00Z"))).toMatchObject({ userId: 4, source: "override", overrideId: 9 });
    expect(onDutyAt(shifts, at("2026-12-21T03:00:00Z"))?.userId).toBe(3);
    expect(coverageGaps(shifts, from, to)).toEqual([]);
    expect([...hoursPerPerson(shifts).values()].reduce((sum, hours) => sum + hours, 0)).toBe(48);
  });
  it("shows a gap where the person's account is off", () => {
    const [from, to] = [at("2026-12-14T04:00:00Z"), at("2026-12-28T04:00:00Z")];
    const shifts = finalSchedule({ timezone: zone, layers: [layer()] }, [], from, to, (id) => id !== 2);
    expect(shifts.map((shift) => shift.userId)).toEqual([1]);
    expect(coverageGaps(shifts, from, to)).toEqual([{ start: from, end: at("2026-12-21T04:00:00Z") }]);
  });
  it("pages the schedule of a service unless it has a policy of its own", () => {
    const policy = (serviceId: number | null) => ({ serviceId, active: true, minSeverity: "warning" as const, steps: [{ delayMinutes: 0, target: "user:7" }] });
    const alert = { severity: "critical" as const, serviceId: 5 };
    expect(stepsFor(alert, [policy(null)], 3)).toEqual(onCallSteps(3));
    expect(stepsFor(alert, [policy(null), policy(5)], 3)[0]!.target).toBe("user:7");
    expect(stepsFor(alert, [policy(null)], null)[0]!.target).toBe("user:7");
    expect(stepsFor({ ...alert, severity: "info" }, [], 3)).toEqual([]);
    expect(parseTarget("schedule:12")).toEqual({ type: "schedule", scheduleId: 12 });
    expect(parseTarget("schedule:x")).toBeNull();
  });
});

describe("error budget", () => {
  const windows = (entries: [number, Count][]) => new Map(entries);
  const count = (total: number, bad: number): Count => ({ total, good: total - bad });

  it("uses the thresholds of the SRE workbook for a 30-day window", () => {
    expect(BURN_RULES.map((rule) => Math.round(burnThreshold(rule, 30, 99.9) * 10) / 10)).toEqual([14.4, 6, 1]);
  });
  it("counts the burn against the budget", () => {
    expect(burnRate(count(1000, 1), 99.9)).toBeCloseTo(1);
    expect(burnRate(count(0, 0), 99.9)).toBeNull();
    expect(Math.round(allowedDowntime(99.9, 30))).toBe(2592);
  });
  it("needs both windows and more than a stray failure to fire", () => {
    const overall = count(43_200, 5);
    const slo = { target: 99.9, windowDays: 30 };
    expect(sloStatus(slo, overall, windows([[5, count(5, 5)], [60, count(60, 5)]])).firing?.key).toBe("fast");
    expect(sloStatus(slo, overall, windows([[5, count(5, 0)], [60, count(60, 5)]])).firing).toBeNull();
    expect(sloStatus(slo, overall, windows([[5, count(5, 1)], [60, count(60, 1)]])).firing).toBeNull();
  });
  it("names the state by what is left", () => {
    const slo = { target: 99, windowDays: 30 };
    const state = (bad: number) => sloStatus(slo, count(10_000, bad), windows([])).state;
    expect([0, 80, 100, 150].map(state)).toEqual(["healthy", "at_risk", "exhausted", "exhausted"]);
    expect(sloStatus(slo, count(0, 0), windows([])).state).toBe("no_data");
    expect(sloStatus(slo, count(10_000, 150), windows([])).budgetLeft).toBeCloseTo(-0.5);
  });
  it("does not spend a month on the first lost probe", () => {
    expect(sloStatus({ target: 99.9, windowDays: 30 }, count(60, 1), windows([]), 1 / 24).budgetLeft).toBeGreaterThan(0.9);
  });
  it("ends the burn-down where the status stands", () => {
    const days = [count(1000, 0), count(1000, 5), count(0, 0), count(1000, 10)];
    const line = burnDown(days, 99, 4);
    expect(line[2]).toBe(line[1]);
    expect(line.at(-1)).toBeCloseTo(sloStatus({ target: 99, windowDays: 4 }, count(3000, 15), windows([])).budgetLeft!);
  });
});

describe("DORA", () => {
  const row = (over: Partial<DeploymentFact> = {}): DeploymentFact => ({ serviceId: 1, status: "succeeded", startedAt: ago(10), finishedAt: null, committedAt: null, unplanned: false, incidentId: null, incidentResolvedAt: null, ...over });

  it("takes the middle value", () => {
    expect([median([]), median([3]), median([1, 9, 2]), median([1, 2, 3, 4])]).toEqual([null, 3, 2, 2.5]);
  });
  it("leaves empty what nothing is known about", () => {
    expect(computeDora([], 30)).toMatchObject({ total: 0, leadTime: null, failRate: null, recovery: null, reworkRate: null });
    expect(computeDora([row({ status: "in_progress" })], 30).total).toBe(0);
  });
  it("counts a deployment that caused an incident as failed until the incident is over", () => {
    const report = computeDora([row({ startedAt: ago(10), incidentId: 4, incidentResolvedAt: ago(8) }), row({ startedAt: ago(5), committedAt: ago(9) })], 7);
    expect(report).toMatchObject({ total: 2, failed: 1, frequency: 2, failRate: 0.5, recovery: 7200, leadTime: 4 * 3600 });
  });
  it("ends a failure with the next good deployment of the same service", () => {
    const report = computeDora([row({ status: "failed", startedAt: ago(10) }), row({ serviceId: 2, startedAt: ago(9) }), row({ startedAt: ago(7), unplanned: true })], 7);
    expect(report.recovery).toBe(3 * 3600);
    expect(report.reworkRate).toBeCloseTo(1 / 3);
  });
});

describe("backups", () => {
  const job = { active: true, rpoHours: 26, restoreTestDays: 90, restoreTestedAt: ago(24), lastSuccessAt: ago(5), createdAt: ago(2400), lastRunOk: true };

  it("puts a failure before lateness and lateness before an old test", () => {
    expect(backupHealth(job, NOW)).toBe("ok");
    expect(backupHealth({ ...job, lastRunOk: false }, NOW)).toBe("failed");
    expect(backupHealth({ ...job, lastSuccessAt: ago(27) }, NOW)).toBe("overdue");
    expect(backupHealth({ ...job, restoreTestedAt: null }, NOW)).toBe("untested");
  });
  it("does not wait for ever for a script nobody installed", () => {
    expect(backupHealth({ ...job, lastSuccessAt: null, lastRunOk: null, createdAt: ago(2) }, NOW)).toBe("waiting");
    expect(backupHealth({ ...job, lastSuccessAt: null, lastRunOk: null, createdAt: ago(30) }, NOW)).toBe("overdue");
  });
  it("notices a copy that has shrunk", () => {
    expect(suspiciousSize(40, [100, 101, 99])).toBe(true);
    expect(suspiciousSize(60, [100, 101, 99])).toBe(false);
    expect(suspiciousSize(1, [100, 100])).toBe(false);
  });
  it("counts a restore test only while it is recent", () => {
    expect(backupChecks({ offsite: true, encrypted: false, immutable: false, restoreTestedAt: ago(24 * 100), restoreTestDays: 90 }, NOW)).toEqual({ offsite: true, encrypted: false, immutable: false, tested: false });
  });
});

describe("service health", () => {
  const signs: HealthSigns = { declared: "operational", incidents: [], monitorsDown: 0, monitorsTotal: 2, criticalAlerts: 0, inMaintenance: false };

  it("takes the worst sign", () => {
    expect(serviceHealth(signs)).toEqual({ status: "operational", reason: null });
    expect(serviceHealth({ ...signs, criticalAlerts: 1, incidents: ["sev2"] })).toEqual({ status: "partial_outage", reason: "incident" });
    expect(serviceHealth({ ...signs, monitorsDown: 2 })).toEqual({ status: "major_outage", reason: "monitor" });
    expect(serviceHealth({ ...signs, declared: "major_outage", criticalAlerts: 1 }).reason).toBe("declared");
  });
  it("expects failing checks during announced work, but not a real incident", () => {
    expect(serviceHealth({ ...signs, inMaintenance: true, monitorsDown: 2, criticalAlerts: 3 }).status).toBe("maintenance");
    expect(serviceHealth({ ...signs, inMaintenance: true, incidents: ["sev1"] }).status).toBe("major_outage");
  });

  // 1 → 2 → 3, 4 → 2, and a loop 3 → 1.
  const edges = [{ serviceId: 1, dependsOnId: 2 }, { serviceId: 2, dependsOnId: 3 }, { serviceId: 4, dependsOnId: 2 }, { serviceId: 3, dependsOnId: 1 }];
  it("follows dependencies both ways and survives a loop", () => {
    expect(dependentsOf(2, edges).sort()).toEqual([1, 3, 4]);
    expect(dependenciesOf(4, edges)).toEqual([2, 3, 1]);
    expect(probableCause(4, edges.slice(0, 3), new Set([2, 3]))).toBe(3);
    expect(probableCause(3, edges.slice(0, 3), new Set([1]))).toBeNull();
  });
  it("draws every service once, below whoever needs it", () => {
    expect(layers(edges.slice(0, 3))).toEqual([[1, 4], [2], [3]]);
    expect(layers(edges).flat().sort()).toEqual([1, 2, 3, 4]);
    expect(layers([])).toEqual([]);
  });
  it("keeps a free slot wherever a dependency passes a row", () => {
    // 1 needs 2 and 3, 2 needs 3: the line from 1 to 3 passes the row of 2.
    const plan = planMap([{ serviceId: 1, dependsOnId: 2 }, { serviceId: 2, dependsOnId: 3 }, { serviceId: 1, dependsOnId: 3 }]);
    expect(plan.rows.map((row) => row.length)).toEqual([1, 2, 1]);
    expect(plan.routes[2]!.via).toEqual(["s1", "e1-3-1", "s3"]);
    expect(planMap(edges).rows.flat().filter((slot) => slot.service).length).toBe(4);
  });
  it("sorts a row so that lines do not cross without need", () => {
    const plan = planMap([{ serviceId: 1, dependsOnId: 4 }, { serviceId: 2, dependsOnId: 3 }]);
    const order = plan.rows.map((row) => row.map((slot) => slot.service));
    expect(order[0]!.indexOf(1) < order[0]!.indexOf(2)).toBe(order[1]!.indexOf(4) < order[1]!.indexOf(3));
  });
  it("scores only what is on record", () => {
    const card = scorecard({ owner: true, onCall: true, runbook: true, monitor: false, slo: false, dashboard: false, logs: false, repo: false, backup: false });
    expect(card).toMatchObject({ percent: 33, passed: ["owner", "onCall", "runbook"] });
  });
});

describe("inventory", () => {
  const asset = { kind: "database", status: "active", environment: "production", supportEndsOn: null, patchedAt: ago(24), reportedAt: ago(1), rebootRequired: false, ownerTeam: "SRE", serviceName: null, backups: 1 };

  it("finds what is wrong with a machine", () => {
    expect(assetIssues(asset, NOW)).toEqual([]);
    expect(assetIssues({ ...asset, supportEndsOn: "2026-12-24", patchedAt: ago(24 * 60), reportedAt: ago(100), rebootRequired: true, ownerTeam: null, backups: 0 }, NOW)).toEqual(["support_over", "unpatched", "reboot", "silent", "no_owner", "no_backup"]);
    expect(assetIssues({ ...asset, supportEndsOn: "2026-12-25" }, NOW)).toEqual(["support_ending"]);
  });
  it("lets a retired machine rest", () => {
    expect(assetIssues({ ...asset, status: "retired", supportEndsOn: "2020-01-01" }, NOW)).toEqual([]);
  });
});

describe("input", () => {
  it("fills in the defaults of a monitor and refuses a broken one", () => {
    expect(monitorSchema.safeParse({ name: "Site", kind: "http", target: "https://example.com" }).success).toBe(true);
    expect(monitorSchema.safeParse({ name: "Site", kind: "smtp", target: "x" }).success).toBe(false);
  });
  it("wants a budget and at least one rotation", () => {
    expect(sloSchema.safeParse({ name: "Up", serviceId: 1, target: 100 }).success).toBe(false);
    expect(scheduleSchema.safeParse({ name: "SRE", timezone: "Asia/Tashkent", layers: [] }).success).toBe(false);
  });
});
