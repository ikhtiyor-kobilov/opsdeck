/**
 * Time-zone aware helpers shared by server and client code.
 *
 * Everything is stored in UTC. People, schedules and `datetime-local` inputs
 * live in a named IANA zone, so conversion happens here and nowhere else.
 */

export function isValidTimeZone(zone: string | null | undefined): zone is string {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Zone given to new accounts until they pick their own in the profile. */
export function defaultTimeZone(raw = process.env.OPSCRAFT_TIMEZONE): string {
  return isValidTimeZone(raw) ? raw : "UTC";
}

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsFormatters.set(timeZone, formatter);
  }
  const out: Record<string, number> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") out[part.type] = Number(part.value);
  }
  return out as unknown as ZonedParts;
}

function offsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Wall-clock time in `timeZone` → UTC instant. Resolved twice so the offset
 * is the one in force at the target moment, which matters around DST changes.
 */
export function zonedToUtc(
  wall: { year: number; month: number; day: number; hour: number; minute: number },
  timeZone: string,
): Date {
  const guess = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  const first = guess - offsetMs(new Date(guess), timeZone);
  return new Date(guess - offsetMs(new Date(first), timeZone));
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `datetime-local` value ("2026-05-01T08:00") read in `timeZone` → ISO string. */
export function localInputToIso(value: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  return zonedToUtc({ year, month, day, hour, minute }, timeZone).toISOString();
}

/** UTC instant → `datetime-local` value as seen on a wall clock in `timeZone`. */
export function toLocalInput(value: Date | string | null | undefined, timeZone: string): string {
  if (!value) return "";
  const p = zonedParts(typeof value === "string" ? new Date(value) : value, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Calendar day ("2026-05-01") of an instant in `timeZone`. */
export function dayKey(value: Date | string, timeZone: string): string {
  return toLocalInput(value, timeZone).slice(0, 10);
}

export type TimeStyle = "datetime" | "date" | "time" | "day";

const WEEKDAYS: Record<string, string[]> = {
  uz: ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  ru: ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"],
};

/**
 * Formats by hand instead of through a locale: browsers and Node ship
 * different ICU data for `uz`, which would break hydration.
 */
export function formatInZone(
  value: Date | string | null | undefined,
  timeZone: string,
  style: TimeStyle = "datetime",
  locale = "en",
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const p = zonedParts(date, timeZone);
  const time = `${pad(p.hour)}:${pad(p.minute)}`;
  const day = `${pad(p.day)}.${pad(p.month)}`;
  if (style === "time") return time;
  if (style === "date") return `${day}.${p.year}`;
  if (style === "day") {
    const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
    return `${(WEEKDAYS[locale] ?? WEEKDAYS.en)![weekday]}, ${day}`;
  }
  return `${day} ${time}`;
}

const RELATIVE: Record<string, { now: string; past: (v: string) => string; future: (v: string) => string; units: [string, string, string, string] }> = {
  uz: { now: "hozirgina", past: (v) => `${v} oldin`, future: (v) => `${v}dan keyin`, units: ["kun", "soat", "daqiqa", "soniya"] },
  en: { now: "just now", past: (v) => `${v} ago`, future: (v) => `in ${v}`, units: ["d", "h", "min", "s"] },
  ru: { now: "только что", past: (v) => `${v} назад`, future: (v) => `через ${v}`, units: ["дн", "ч", "мин", "с"] },
};

export function formatRelative(value: Date | string | null | undefined, locale = "en", now = Date.now()): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  const words = RELATIVE[locale] ?? RELATIVE.en!;
  const diff = now - date.getTime();
  const abs = Math.abs(diff);
  const sizes = [86_400_000, 3_600_000, 60_000, 1000];
  for (let i = 0; i < 3; i += 1) {
    if (abs >= sizes[i]!) {
      // What is over is counted in full units; "in 1 day" for 47 hours would mislead.
      const count = diff < 0 ? Math.round(abs / sizes[i]!) : Math.floor(abs / sizes[i]!);
      const text = `${count} ${words.units[i]}`;
      return diff < 0 ? words.future(text) : words.past(text);
    }
  }
  return words.now;
}

/** Midnight at the start of the local day that contains `date`, `offsetDays` later. */
export function startOfLocalDay(date: Date, timeZone: string, offsetDays = 0): Date {
  const { year, month, day } = zonedParts(date, timeZone);
  return zonedToUtc({ year, month, day: day + offsetDays, hour: 0, minute: 0 }, timeZone);
}

/** Every zone the runtime knows, for a picker. `current` is kept even if it is an alias. */
export function timeZones(current: string): string[] {
  return [...new Set(["UTC", current, ...Intl.supportedValuesOf("timeZone")])];
}
