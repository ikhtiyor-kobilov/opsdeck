import { zonedParts, zonedToUtc } from "@/lib/time";

/** Who is on duty when. Pure calendar arithmetic, shared by paging, the pages and the tests. */

export type ScheduleLayer = {
  id: string;
  name: string;
  /** In order of rotation. */
  userIds: number[];
  /** First day of the rotation, "2026-01-05", in the zone of the schedule. */
  startsOn: string;
  /** When the shift changes hands, "09:00". */
  handoff: string;
  shiftDays: number;
  /** Only these hours of these days (1 = Monday). An end before the start runs into the next day. */
  window?: { days: number[]; from: string; to: string } | null;
};

export type Shift = { start: Date; end: Date; userId: number; source: "rotation" | "override"; overrideId?: number };
type Override = { id: number; userId: number; startsAt: Date; endsAt: Date };
type Interval = { start: Date; end: Date };

const DAY_MS = 86_400_000;

const clock = (value: string) => value.split(":").map(Number) as [number, number];

/** Day number since 1970 of a calendar date, so that dates can be counted without a clock. */
const dayNumber = (year: number, month: number, day: number) => Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
const isoDayNumber = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number) as [number, number, number];
  return dayNumber(year, month, day);
};
const localDayNumber = (date: Date, zone: string) => {
  const parts = zonedParts(date, zone);
  return dayNumber(parts.year, parts.month, parts.day);
};

/** Wall-clock time on a counted day → instant. A day of the zone can have 23 or 25 hours. */
function at(day: number, time: string, zone: string): Date {
  const date = new Date(day * DAY_MS);
  const [hour, minute] = clock(time);
  return zonedToUtc({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour, minute }, zone);
}

/** 1970-01-01 was a Thursday. 1 = Monday, 7 = Sunday. */
const weekday = (day: number) => ((((day + 3) % 7) + 7) % 7) + 1;

function overlap(a: Interval, b: Interval): Interval | null {
  const start = a.start > b.start ? a.start : b.start;
  const end = a.end < b.end ? a.end : b.end;
  return start < end ? { start, end } : null;
}

function layerShifts(layer: ScheduleLayer, zone: string, range: Interval): Shift[] {
  if (layer.userIds.length === 0 || layer.shiftDays < 1) return [];
  const first = isoDayNumber(layer.startsOn);
  const shifts: Shift[] = [];
  let turn = Math.max(0, Math.floor((localDayNumber(range.start, zone) - first) / layer.shiftDays) - 1);
  for (; ; turn += 1) {
    const start = at(first + turn * layer.shiftDays, layer.handoff, zone);
    if (start >= range.end) break;
    const within = overlap({ start, end: at(first + (turn + 1) * layer.shiftDays, layer.handoff, zone) }, range);
    if (within) shifts.push({ ...within, userId: layer.userIds[turn % layer.userIds.length]!, source: "rotation" });
  }
  const { window } = layer;
  if (!window) return shifts;

  const open: Interval[] = [];
  const last = localDayNumber(range.end, zone);
  // The day before is included for a night window that began then.
  for (let day = localDayNumber(range.start, zone) - 1; day <= last; day += 1) {
    if (!window.days.includes(weekday(day))) continue;
    open.push({ start: at(day, window.from, zone), end: at(window.to > window.from ? day : day + 1, window.to, zone) });
  }
  return shifts.flatMap((shift) => open.flatMap((hours) => {
    const within = overlap(shift, hours);
    return within ? [{ ...shift, ...within }] : [];
  }));
}

/** Lays one shift over the others: whatever it covers belongs to it. */
function paint(base: Shift[], top: Shift): Shift[] {
  const rest = base.flatMap((shift) => {
    if (shift.end <= top.start || shift.start >= top.end) return [shift];
    const parts: Shift[] = [];
    if (shift.start < top.start) parts.push({ ...shift, end: top.start });
    if (shift.end > top.end) parts.push({ ...shift, start: top.end });
    return parts;
  });
  return [...rest, top];
}

/**
 * The final schedule for a period: later layers cover earlier ones and overrides
 * cover everything. A person whose account is off covers nothing, so the layer
 * below, or a visible gap, takes their place instead of a page nobody reads.
 */
export function finalSchedule(schedule: { timezone: string; layers: ScheduleLayer[] }, overrides: Override[], from: Date, to: Date, isActive: (userId: number) => boolean = () => true): Shift[] {
  const range = { start: from, end: to };
  let result: Shift[] = [];
  for (const layer of schedule.layers) {
    for (const shift of layerShifts(layer, schedule.timezone, range)) if (isActive(shift.userId)) result = paint(result, shift);
  }
  for (const override of [...overrides].sort((a, b) => a.id - b.id)) {
    const within = overlap({ start: override.startsAt, end: override.endsAt }, range);
    if (within && isActive(override.userId)) result = paint(result, { ...within, userId: override.userId, source: "override", overrideId: override.id });
  }
  result.sort((a, b) => a.start.getTime() - b.start.getTime());

  // Back-to-back pieces of the same person read as one shift.
  const merged: Shift[] = [];
  for (const shift of result) {
    const previous = merged.at(-1);
    if (previous && previous.end.getTime() === shift.start.getTime() && previous.userId === shift.userId && previous.overrideId === shift.overrideId) previous.end = shift.end;
    else merged.push({ ...shift });
  }
  return merged;
}

/** Periods in which nobody would be paged. */
export function coverageGaps(shifts: Interval[], from: Date, to: Date): Interval[] {
  const gaps: Interval[] = [];
  let covered = from;
  for (const shift of [...shifts].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    if (shift.start > covered) gaps.push({ start: covered, end: shift.start });
    if (shift.end > covered) covered = shift.end;
  }
  if (covered < to) gaps.push({ start: covered, end: to });
  return gaps;
}

export const onDutyAt = (shifts: Shift[], moment: Date): Shift | null => shifts.find((shift) => shift.start <= moment && shift.end > moment) ?? null;

/** Hours per person, to see whether the load is shared evenly. */
export function hoursPerPerson(shifts: Shift[]): Map<number, number> {
  const hours = new Map<number, number>();
  for (const shift of shifts) hours.set(shift.userId, (hours.get(shift.userId) ?? 0) + (shift.end.getTime() - shift.start.getTime()) / 3_600_000);
  return hours;
}
