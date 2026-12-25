import type { UptimeDay } from "@/lib/ops/monitors";
import { formatPercent, uptimePercent } from "@/lib/ops/monitor-rules";
import { cn } from "@/lib/utils";

/** Yellow from the first lost check, red once the day was worse than 99 %. */
function tone({ total, failed }: UptimeDay): string {
  if (total === 0) return "color-mix(in oklab, var(--color-ink) 13%, transparent)";
  if (failed === 0) return "var(--color-safe)";
  return failed / total < 0.01 ? "var(--color-solar)" : "var(--color-fire)";
}

const local = (day: string) => day.slice(5).split("-").reverse().join(".");

export function UptimeBars({ days, label, empty, className }: { days: UptimeDay[]; label: string; /** What a day without results is called. */ empty: string; className?: string }) {
  const total = days.reduce((sum, day) => sum + day.total, 0);
  const failed = days.reduce((sum, day) => sum + day.failed, 0);
  return (
    <span role="img" aria-label={`${label}: ${formatPercent(uptimePercent(total, failed))}`} className={cn("uptime", className)}>
      {days.map((day) => (
        <span key={day.day} title={`${local(day.day)}: ${day.total === 0 ? empty : formatPercent(uptimePercent(day.total, day.failed))}`} style={{ "--tone": tone(day) } as React.CSSProperties} />
      ))}
    </span>
  );
}

export const sumUptime = (days: UptimeDay[] = []) => uptimePercent(days.reduce((sum, day) => sum + day.total, 0), days.reduce((sum, day) => sum + day.failed, 0));
