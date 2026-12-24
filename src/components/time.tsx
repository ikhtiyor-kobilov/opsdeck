"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { formatInZone, formatRelative, type TimeStyle } from "@/lib/time";
import { durationBetween } from "@/lib/utils";

type Value = Date | string | null | undefined;

/** Re-renders on an interval so relative times stay true on a screen nobody touches. */
function useTick(ms: number, active = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms, active]);
  return now;
}

/** An instant in the user's own time zone; the full date and zone are in the tooltip. */
export function Time({ value, style = "datetime", className }: { value: Value; style?: TimeStyle | "relative"; className?: string }) {
  const { locale, timeZone } = useI18n();
  const relative = style === "relative";
  const now = useTick(30_000, relative);
  if (!value) return <span className={className}>–</span>;
  const date = new Date(value);
  return (
    <time dateTime={date.toISOString()} title={`${formatInZone(date, timeZone, "datetime", locale)} ${timeZone}`} className={className} suppressHydrationWarning>
      {relative ? formatRelative(date, locale, now) : formatInZone(date, timeZone, style, locale)}
    </time>
  );
}

/** Running stopwatch from `since`, or the final duration once `until` is known. */
export function Elapsed({ since, until, className }: { since: Date | string; until?: Value; className?: string }) {
  const now = useTick(1000, !until);
  return (
    <span className={className} suppressHydrationWarning>
      {durationBetween(since, until ?? new Date(now))}
    </span>
  );
}
