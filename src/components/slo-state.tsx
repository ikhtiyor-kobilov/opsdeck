import { Meter } from "@/components/ui";
import type { Translator } from "@/lib/i18n";
import type { SloStatus } from "@/lib/ops/slo";
import { cn } from "@/lib/utils";

const LOOK: Record<SloStatus["state"], string> = {
  healthy: "bg-safe/15 text-ok ring-safe/50",
  at_risk: "bg-solar/15 text-warn ring-solar/45",
  burning: "bg-fire text-white ring-transparent",
  exhausted: "bg-fire/15 text-danger ring-fire/50",
  no_data: "bg-surface-2 text-muted ring-line-strong/60",
};

export function SloStateChip({ state, t }: { state: SloStatus["state"]; t: Translator }) {
  return <span className={cn("chip ring-1", LOOK[state])}>{t(`slo.state.${state}`)}</span>;
}

/** What is left of the error budget. An overspent one shows how far below zero it is. */
export function BudgetMeter({ left, label }: { left: number | null; label: string }) {
  if (left === null) return <span className="text-muted">–</span>;
  const tone = left <= 0 ? "danger" : left < 0.25 ? "warn" : "ok";
  return (
    <span className="flex items-center gap-3">
      <Meter value={left} tone={tone} label={label} className="min-w-16 flex-1" />
      <span className={cn("figure w-12 text-right text-[13px]", tone === "danger" ? "text-danger" : tone === "warn" ? "text-warn" : "")}>{Math.round(left * 100)}%</span>
    </span>
  );
}
