import type { Translator } from "@/lib/i18n";
import type { Dora } from "@/lib/ops/dora";
import { cn, formatSeconds } from "@/lib/utils";

const percent = (value: number | null) => (value === null ? "–" : `${Math.round(value * 100)}%`);

/** Better or worse than the period before, in words and not by colour alone. */
function Trend({ now, before, lowerIsBetter, t }: { now: number | null; before: number | null; lowerIsBetter: boolean; t: Translator }) {
  if (now === null || before === null) return <span className="text-muted">{t("dora.noCompare")}</span>;
  if (Math.abs(now - before) < 1e-9 || (before !== 0 && Math.abs(now / before - 1) < 0.05)) return <span className="text-muted">{t("dora.same")}</span>;
  const better = now < before === lowerIsBetter;
  return <span className={better ? "text-ok" : "text-warn"}>{t(better ? "dora.better" : "dora.worse")}</span>;
}

/** The five DORA metrics against the same span before. */
export function DoraPanel({ current, previous, t }: { current: Dora; previous: Dora; t: Translator }) {
  const cells = [
    { key: "frequency", value: current.total === 0 ? "–" : t("dora.perWeek", { count: current.frequency.toFixed(1) }), now: current.total ? current.frequency : null, before: previous.total ? previous.frequency : null, lowerIsBetter: false },
    { key: "leadTime", value: formatSeconds(current.leadTime), now: current.leadTime, before: previous.leadTime, lowerIsBetter: true },
    { key: "failRate", value: percent(current.failRate), now: current.failRate, before: previous.failRate, lowerIsBetter: true },
    { key: "recovery", value: formatSeconds(current.recovery), now: current.recovery, before: previous.recovery, lowerIsBetter: true },
    { key: "reworkRate", value: percent(current.reworkRate), now: current.reworkRate, before: previous.reworkRate, lowerIsBetter: true },
  ];
  const comparable = previous.total > 0;
  return (
    <dl className="panel grid grid-cols-2 lg:grid-cols-5">
      {cells.map((cell, index) => (
        <div key={cell.key} className={cn("-mb-px -mr-px border-b border-r border-line px-4 py-3", index === 0 && "max-lg:col-span-2")} title={t(`dora.${cell.key}.hint`)}>
          <dt className="label">{t(`dora.${cell.key}`)}</dt>
          <dd className="reading mt-1 text-[24px] leading-8">{cell.value}</dd>
          {comparable ? (
            <dd className="text-[13px]">
              <Trend now={cell.now} before={cell.before} lowerIsBetter={cell.lowerIsBetter} t={t} />
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
