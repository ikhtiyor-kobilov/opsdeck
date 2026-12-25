import type { Translator } from "@/lib/i18n";
import type { BackupHealth } from "@/lib/ops/options";
import { cn } from "@/lib/utils";

const LOOK: Record<BackupHealth, string> = {
  ok: "bg-safe/15 text-ok ring-safe/50",
  untested: "bg-solar/15 text-warn ring-solar/45",
  waiting: "bg-surface-2 text-ink ring-line-strong/60",
  overdue: "bg-fire/15 text-danger ring-fire/50",
  failed: "bg-fire text-white ring-transparent",
};

export function BackupHealthChip({ health, active, t }: { health: BackupHealth; active: boolean; t: Translator }) {
  return <span className={cn("chip ring-1", active ? LOOK[health] : "bg-surface-2 text-muted ring-line-strong/60")}>{t(active ? `bk.health.${health}` : "mon.state.paused")}</span>;
}
