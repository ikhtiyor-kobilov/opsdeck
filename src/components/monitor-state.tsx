import type { Translator } from "@/lib/i18n";
import type { MonitorState } from "@/lib/ops/options";
import { cn } from "@/lib/utils";

const LOOK: Record<MonitorState | "paused", string> = {
  up: "bg-safe/15 text-ok ring-safe/50",
  down: "bg-fire text-white ring-transparent",
  pending: "bg-surface-2 text-ink ring-line-strong/60",
  paused: "bg-surface-2 text-muted ring-line-strong/60",
};

export function MonitorStateChip({ monitor, t }: { monitor: { state: MonitorState; active: boolean }; t: Translator }) {
  const state = monitor.active ? monitor.state : "paused";
  return <span className={cn("chip ring-1", LOOK[state])}>{t(`mon.state.${state}`)}</span>;
}
