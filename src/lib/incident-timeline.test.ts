import { describe, expect, it } from "vitest";
import { buildIncidentTimeline } from "@/lib/incident-timeline";

describe("buildIncidentTimeline", () => {
  const detectedAt = "2026-01-01T00:00:00.000Z";

  it("returns a single ongoing open segment when there are no status changes", () => {
    const now = new Date("2026-01-01T00:10:00.000Z");
    const segments = buildIncidentTimeline(detectedAt, null, [], now);
    expect(segments).toEqual([
      { status: "open", start: new Date(detectedAt), end: now, ongoing: true },
    ]);
  });

  it("splits into segments at each status change, ending at resolvedAt", () => {
    const resolvedAt = "2026-01-01T01:00:00.000Z";
    const updates = [
      { status: "investigating" as const, createdAt: "2026-01-01T00:05:00.000Z" },
      { status: "identified" as const, createdAt: "2026-01-01T00:20:00.000Z" },
      { status: "resolved" as const, createdAt: resolvedAt },
    ];
    const segments = buildIncidentTimeline(detectedAt, resolvedAt, updates, new Date());

    expect(segments.map((s) => s.status)).toEqual(["open", "investigating", "identified", "resolved"]);
    expect(segments[0]!.start).toEqual(new Date(detectedAt));
    expect(segments[0]!.end).toEqual(new Date("2026-01-01T00:05:00.000Z"));
    expect(segments.at(-1)!.end).toEqual(new Date(resolvedAt));
    expect(segments.every((s) => !s.ongoing)).toBe(true);
  });

  it("ignores updates without a status (plain text notes)", () => {
    const now = new Date("2026-01-01T00:30:00.000Z");
    const updates = [
      { status: null, createdAt: "2026-01-01T00:02:00.000Z" },
      { status: "investigating" as const, createdAt: "2026-01-01T00:05:00.000Z" },
    ];
    const segments = buildIncidentTimeline(detectedAt, null, updates, now);
    expect(segments.map((s) => s.status)).toEqual(["open", "investigating"]);
  });

  it("marks only the last segment as ongoing when unresolved", () => {
    const now = new Date("2026-01-01T00:30:00.000Z");
    const updates = [{ status: "investigating" as const, createdAt: "2026-01-01T00:05:00.000Z" }];
    const segments = buildIncidentTimeline(detectedAt, null, updates, now);
    expect(segments[0]!.ongoing).toBe(false);
    expect(segments[1]!.ongoing).toBe(true);
  });
});
