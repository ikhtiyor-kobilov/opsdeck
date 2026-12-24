import { describe, expect, it } from "vitest";
import { defaultTimeZone, formatInZone, formatRelative, isValidTimeZone, localInputToIso, startOfLocalDay, toLocalInput, zonedToUtc } from "@/lib/time";

describe("time zones", () => {
  it("validates IANA names", () => {
    expect(isValidTimeZone("Asia/Tashkent")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(defaultTimeZone("nonsense")).toBe("UTC");
    expect(defaultTimeZone("Asia/Tashkent")).toBe("Asia/Tashkent");
  });

  it("reads datetime-local input in the given zone, not the server's", () => {
    expect(localInputToIso("2026-05-01T08:00", "Asia/Tashkent")).toBe("2026-05-01T03:00:00.000Z");
    expect(localInputToIso("2026-05-01T08:00", "UTC")).toBe("2026-05-01T08:00:00.000Z");
    expect(localInputToIso("garbage", "UTC")).toBeNull();
  });

  it("round-trips an instant through the input value", () => {
    const iso = "2026-12-31T21:30:00.000Z";
    const local = toLocalInput(iso, "Asia/Tashkent");
    expect(local).toBe("2027-01-01T02:30");
    expect(localInputToIso(local, "Asia/Tashkent")).toBe(iso);
  });

  it("uses the offset in force on the target date across DST", () => {
    expect(zonedToUtc({ year: 2026, month: 1, day: 15, hour: 9, minute: 0 }, "Europe/Berlin").toISOString()).toBe("2026-01-15T08:00:00.000Z");
    expect(zonedToUtc({ year: 2026, month: 7, day: 15, hour: 9, minute: 0 }, "Europe/Berlin").toISOString()).toBe("2026-07-15T07:00:00.000Z");
  });

  it("finds local midnight on either side of a DST change", () => {
    const noon = new Date("2026-03-29T10:00:00Z");
    expect(startOfLocalDay(noon, "Europe/Berlin").toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(startOfLocalDay(noon, "Europe/Berlin", 1).toISOString()).toBe("2026-03-29T22:00:00.000Z");
  });

  it("formats without depending on ICU locale data", () => {
    expect(formatInZone("2026-05-01T03:00:00Z", "Asia/Tashkent")).toBe("01.05 08:00");
    expect(formatInZone("2026-05-01T03:00:00Z", "Asia/Tashkent", "day", "uz")).toBe("Jum, 01.05");
    expect(formatInZone(null, "UTC")).toBe("—");
    const now = Date.parse("2026-05-01T10:00:00Z");
    expect(formatRelative("2026-05-01T09:55:00Z", "uz", now)).toBe("5 daqiqa oldin");
    expect(formatRelative("2026-05-01T12:00:00Z", "ru", now)).toBe("через 2 ч");
    expect(formatRelative("2026-05-03T09:30:00Z", "uz", now)).toBe("2 kundan keyin");
    expect(formatRelative("2026-05-01T09:59:50Z", "en", now)).toBe("just now");
  });
});
