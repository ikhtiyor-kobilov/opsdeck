"use client";

import { useEffect, useState } from "react";
import { durationBetween } from "@/lib/utils";

export function Elapsed({
  since,
  until,
  className,
}: {
  since: string | Date;
  until?: string | Date | null;
  className?: string;
}) {
  const [, setTick] = useState(0);
  const active = !until;

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [active]);

  return (
    <span className={className} suppressHydrationWarning>
      {durationBetween(since, until ?? (active ? new Date() : null))}
    </span>
  );
}
