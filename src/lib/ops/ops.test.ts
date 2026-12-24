import { describe, expect, it } from "vitest";
import { normalizePayload, normalizeSeverity } from "@/lib/ops/alert-payloads";
import { availableActions, conflictsWith, mayApprove, nextStatus } from "@/lib/ops/changes";
import { FALLBACK_STEPS, dueSteps, parseTarget, stepsFor } from "@/lib/ops/escalation";

describe("change workflow", () => {
  it("routes normal changes through approval and lets the others skip it", () => {
    expect(nextStatus("draft", "submit", "normal")).toBe("pending_approval");
    expect(nextStatus("draft", "submit", "standard")).toBe("approved");
    expect(nextStatus("draft", "submit", "emergency")).toBe("approved");
  });

  it("refuses illegal jumps", () => {
    expect(nextStatus("draft", "start", "normal")).toBeNull();
    expect(nextStatus("completed", "cancel", "normal")).toBeNull();
    expect(availableActions("in_progress")).toEqual(["complete", "fail"]);
  });

  it("lets nobody approve what they asked for or wrote", () => {
    const change = { requesterId: 1, editorIds: [] };
    const edited = { requesterId: 1, editorIds: [2] };
    expect(mayApprove(1, change, [1, 2])).toBe(false);
    expect(mayApprove(2, change, [1, 2])).toBe(true);
    // Rewriting somebody else's change does not make it safe to approve.
    expect(mayApprove(2, edited, [1, 2, 3])).toBe(false);
    expect(mayApprove(1, edited, [1, 2, 3])).toBe(false);
    expect(mayApprove(3, edited, [1, 2, 3])).toBe(true);
    expect(mayApprove(2, edited, [1, 2])).toBe(false);
    expect(mayApprove(1, edited, [1, 2])).toBe(true);
    // Somebody else's edit on top does not wash it clean.
    expect(mayApprove(2, { requesterId: 1, editorIds: [2, 1] }, [1, 2, 3])).toBe(false);
    expect(mayApprove(1, change, [1])).toBe(true);
  });

  it("detects overlapping windows on a shared service only", () => {
    const at = (h: number) => new Date(Date.UTC(2026, 0, 1, h));
    const base = { id: 1, status: "approved" as const, plannedStart: at(1), plannedEnd: at(3), serviceIds: [7] };
    expect(conflictsWith(base, { ...base, id: 2, plannedStart: at(2), plannedEnd: at(4) })).toBe(true);
    expect(conflictsWith(base, { ...base, id: 2, plannedStart: at(3), plannedEnd: at(4) })).toBe(false);
    expect(conflictsWith(base, { ...base, id: 2, serviceIds: [8] })).toBe(false);
    expect(conflictsWith(base, { ...base, id: 2, status: "completed" })).toBe(false);
  });
});

describe("alert payloads", () => {
  it("reads Alertmanager batches", () => {
    const [firing, resolved] = normalizePayload("alertmanager", {
      status: "firing",
      alerts: [
        { status: "firing", labels: { alertname: "HostDown", severity: "critical", instance: "db1:9100" }, annotations: { summary: "db1 is down" }, startsAt: "2026-01-01T00:00:00Z", fingerprint: "abc" },
        { status: "resolved", labels: { alertname: "Disk", severity: "warning" }, annotations: {}, startsAt: "0001-01-01T00:00:00Z" },
      ],
    });
    expect(firing).toMatchObject({ fingerprint: "abc", title: "db1 is down", severity: "critical", status: "firing" });
    expect(resolved).toMatchObject({ title: "Disk", status: "resolved", startsAt: null });
  });

  it("pairs a Zabbix problem with its recovery", () => {
    const problem = { event_id: "991", event_name: "Replication lag", host: "db-03", severity: "High", event_value: "1" };
    const [open] = normalizePayload("zabbix", problem);
    const [closed] = normalizePayload("zabbix", { ...problem, event_value: "0" });
    expect(open).toMatchObject({ title: "db-03: Replication lag", severity: "critical", status: "firing" });
    expect(closed).toMatchObject({ fingerprint: open!.fingerprint, status: "resolved" });
  });

  it("gives equal generic alerts equal fingerprints regardless of label order", () => {
    const [a] = normalizePayload("generic", { title: "CrashLoopBackOff", labels: { namespace: "prod", pod: "api-2" } });
    const [b] = normalizePayload("generic", { title: "CrashLoopBackOff", labels: { pod: "api-2", namespace: "prod" } });
    expect(a!.fingerprint).toBe(b!.fingerprint);
  });

  it("survives junk", () => {
    expect(normalizePayload("alertmanager", { alerts: [null, 3, "x"] })).toEqual([]);
    expect(normalizePayload("generic", "nope")).toEqual([]);
    expect(normalizePayload("generic", [{ severity: "critical" }])).toEqual([]);
    expect(normalizeSeverity("Disaster")).toBe("critical");
    expect(normalizeSeverity(undefined)).toBe("warning");
  });
});

describe("escalation", () => {
  const steps = [
    { delayMinutes: 0, target: "role:operator" },
    { delayMinutes: 10, target: "role:admin" },
  ];
  const policy = (serviceId: number | null, minSeverity: "critical" | "warning" = "warning") => ({ serviceId, minSeverity, active: true, steps });

  it("prefers the service policy and falls back when nothing matches", () => {
    const own = { ...policy(5), steps: [steps[1]!] };
    expect(stepsFor({ severity: "critical", serviceId: 5 }, [policy(null), own])).toEqual([steps[1]]);
    expect(stepsFor({ severity: "critical", serviceId: 6 }, [own])).toEqual(FALLBACK_STEPS);
    expect(stepsFor({ severity: "info", serviceId: null }, [])).toEqual([]);
    expect(stepsFor({ severity: "warning", serviceId: null }, [policy(null, "critical")])).toEqual([]);
  });

  it("tells everybody who may take an alert at once where nothing is set up", () => {
    const first = dueSteps(FALLBACK_STEPS, 0, new Date(), new Date()).map((step) => step.target);
    expect(first).toEqual(["role:operator", "role:editor", "role:admin", "channel"]);
  });

  it("fires each step once, when its delay has passed", () => {
    const since = new Date("2026-01-01T00:00:00Z");
    const at = (m: number) => new Date(since.getTime() + m * 60_000);
    expect(dueSteps(steps, 0, since, at(1))).toEqual([steps[0]]);
    expect(dueSteps(steps, 1, since, at(9))).toEqual([]);
    expect(dueSteps(steps, 1, since, at(10))).toEqual([steps[1]]);
    expect(dueSteps(steps, 2, since, at(99))).toEqual([]);
  });

  it("parses targets strictly", () => {
    expect(parseTarget("user:12")).toEqual({ type: "user", userId: 12 });
    expect(parseTarget("user:abc")).toBeNull();
    expect(parseTarget("role:")).toBeNull();
    expect(parseTarget("oncall:Primary")).toBeNull();
    expect(parseTarget("channel")).toEqual({ type: "channel" });
  });
});
