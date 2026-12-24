import Link from "next/link";
import { Panel, PanelHeader } from "@/components/ui";
import type { ChangeRow } from "@/lib/ops/queries";
import { formatInZone } from "@/lib/time";
import { cn } from "@/lib/utils";

const BAR: Record<string, string> = {
  draft: "border-2 border-dashed border-line-strong bg-surface text-ink",
  pending_approval: "border-2 border-dashed border-solar bg-solar/20 text-ink",
  approved: "bg-caution text-white",
  in_progress: "bg-alarm text-signal-ink",
};

/** Two weeks of maintenance windows on one time axis, so overlaps are visible before they hurt. */
export function ChangeCalendar({ title, empty, locale, timeZone, days, end, now, changes }: { title: string; empty: string; locale: string; timeZone: string; days: { key: string; start: Date }[]; end: Date; now: Date; changes: ChangeRow[] }) {
  const from = days[0]!.start.getTime();
  const span = end.getTime() - from;
  const at = (date: Date) => Math.min(100, Math.max(0, ((date.getTime() - from) / span) * 100));
  return (
    <Panel as="section">
      <PanelHeader title={title} />
      {changes.length === 0 ? (
        <p className="px-4 py-4 text-[14px] text-muted">{empty}</p>
      ) : (
        <div className="overflow-x-auto px-4 pb-4 pt-3">
          <div className="relative min-w-[760px]">
            <div className="flex border-b border-line-strong">
              {days.map((day, index) => (
                <span key={day.key} className={cn("flex-1 border-l border-line px-1.5 pb-1.5 text-[12.5px] font-medium leading-tight", index === 0 ? "text-ink" : "text-muted")}>
                  {formatInZone(day.start, timeZone, "day", locale)}
                </span>
              ))}
            </div>
            <div className="relative">
            <div className="absolute inset-0 flex" aria-hidden>
              {days.map((day) => (
                <span key={day.key} className="flex-1 border-l border-line" />
              ))}
            </div>
            <ul className="relative space-y-1.5 py-2.5">
              {changes.map((change) => {
                const left = at(change.plannedStart);
                const width = Math.max(0.6, at(change.plannedEnd) - left);
                const inside = width > 22;
                const label = `${change.ref} ${change.title}`;
                return (
                  <li key={change.id} className="relative h-7">
                    <Link href={`/changes/${change.id}`} title={`${label}, ${formatInZone(change.plannedStart, timeZone, "datetime", locale)}`} className={cn("absolute inset-y-0 rounded-tag hover:brightness-110", BAR[change.status])} style={{ left: `${left}%`, width: `${width}%` }}>
                      <span className={cn("absolute top-1/2 -translate-y-1/2 truncate whitespace-nowrap px-2 text-[13px] font-medium", inside ? "inset-x-0" : left > 60 ? "right-full text-ink" : "left-full text-ink")}>{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <span className="absolute inset-y-0 w-0.5 bg-fire" style={{ left: `${at(now)}%` }} aria-hidden />
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
