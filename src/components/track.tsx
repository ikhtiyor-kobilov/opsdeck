import { Activity, Infinity as Loop, TerminalSquare } from "lucide-react";
import type { Track } from "@/lib/ops/options";
import { cn } from "@/lib/utils";

const LOOK = {
  devops: { icon: Loop, text: "text-devops", chip: "bg-devops/12 text-devops ring-devops/35" },
  sre: { icon: Activity, text: "text-sre", chip: "bg-sre/12 text-sre ring-sre/35" },
  sysadmin: { icon: TerminalSquare, text: "text-sysadmin", chip: "bg-sysadmin/12 text-sysadmin ring-sysadmin/35" },
} as const;

/** The mark of a track. The name always stands next to it, so it is hidden from screen readers. */
export function TrackIcon({ track, size = 18, className }: { track: Track; size?: number; className?: string }) {
  const { icon: Icon, text } = LOOK[track];
  return <Icon size={size} className={cn("shrink-0", text, className)} aria-hidden />;
}

export function TrackChip({ track, label }: { track: Track; label: string }) {
  return (
    <span className={cn("chip ring-1", LOOK[track].chip)}>
      <TrackIcon track={track} size={13} /> {label}
    </span>
  );
}
