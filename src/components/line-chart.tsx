"use client";

import { useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";

/** `value` null is a hole: nothing was measured, so nothing is drawn. `bad` marks the moment on the time axis. */
export type ChartPoint = { label: string; value: number | null; bad?: number };

const HEIGHT = 168;
const show = (value: number | null, unit: "ms" | "percent") => (value === null ? "–" : unit === "ms" ? `${Math.round(value)} ms` : `${Math.round(value)}%`);

/** One measure over time, with a crosshair. The same numbers are in a table for screen readers. */
export function LineChart({ title, points, unit, floor = 0, reference, action, badLabel }: { title: string; points: ChartPoint[]; unit: "ms" | "percent"; floor?: number; reference?: { value: number; label: string }; action?: ReactNode; badLabel: string }) {
  const { t } = useI18n();
  const [active, setActive] = useState<number | null>(null);
  const known = points.flatMap((point) => (point.value === null ? [] : [point.value]));
  if (known.length === 0) {
    return (
      <figure className="p-4">
        <figcaption className="flex items-center justify-between gap-3">
          <h2 className="text-[14px]">{title}</h2>
          {action}
        </figcaption>
        <p className="py-8 text-[14px] text-muted">{t("chart.noData")}</p>
      </figure>
    );
  }
  const high = nice(Math.max(...known, reference?.value ?? 0, 1));
  const low = Math.min(floor, ...known);
  const x = (index: number) => (points.length === 1 ? 50 : (index / (points.length - 1)) * 100);
  const y = (value: number) => 100 - ((value - low) / (high - low || 1)) * 100;
  let path = "";
  points.forEach((point, index) => {
    if (point.value !== null) path += `${path === "" || points[index - 1]?.value === null ? "M" : "L"}${x(index).toFixed(2)},${y(point.value).toFixed(2)}`;
  });
  const at = active === null ? null : points[active]!;
  const last = points.findLast((point) => point.value !== null)!;
  return (
    <figure className="p-4">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-[14px]">{title}</h2>
        <span className="flex items-center gap-4">
          <span className="text-[13px] text-muted">
            {at ? `${at.label} ` : ""}
            <span className="reading text-[20px] text-ink">{show((at ?? last).value, unit)}</span>
            {at?.bad ? <span className="ml-2 text-danger">{`${badLabel}: ${at.bad}`}</span> : null}
          </span>
          {action}
        </span>
      </figcaption>
      <div className="mt-3 grid grid-cols-[1fr_auto] gap-x-2" aria-hidden>
        <div
          className="relative touch-pan-y"
          style={{ height: HEIGHT }}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            setActive(Math.max(0, Math.min(points.length - 1, Math.round(((event.clientX - box.left) / box.width) * (points.length - 1)))));
          }}
          onPointerLeave={() => setActive(null)}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {[0, 50, 100].map((line) => (
              <line key={line} x1="0" x2="100" y1={line} y2={line} className={line === 100 ? "stroke-line-strong" : "stroke-line"} vectorEffect="non-scaling-stroke" strokeWidth="1" />
            ))}
            {reference ? <line x1="0" x2="100" y1={y(reference.value)} y2={y(reference.value)} className="stroke-warn" vectorEffect="non-scaling-stroke" strokeWidth="1" strokeDasharray="5 4" /> : null}
            <path d={path} fill="none" className="stroke-accent" vectorEffect="non-scaling-stroke" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {active !== null ? <line x1={x(active)} x2={x(active)} y1="0" y2="100" className="stroke-muted" vectorEffect="non-scaling-stroke" strokeWidth="1" /> : null}
          </svg>
          {points.map((point, index) => (point.bad ? <span key={index} className="absolute bottom-0 h-2 w-[3px] -translate-x-1/2 rounded-t-full bg-fire" style={{ left: `${x(index)}%` }} /> : null))}
          {at?.value !== null && at ? <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-accent" style={{ left: `${x(active!)}%`, top: `${y(at.value)}%` }} /> : null}
          {reference ? <span className="absolute left-0 -translate-y-full text-[12px] text-warn" style={{ top: `${y(reference.value)}%` }}>{reference.label}</span> : null}
        </div>
        <div className="figure flex flex-col justify-between text-right text-[12px] leading-none text-muted" style={{ height: HEIGHT }}>
          <span>{show(high, unit)}</span>
          <span>{show((high + low) / 2, unit)}</span>
          <span>{show(low, unit)}</span>
        </div>
        <div className="figure mt-1.5 flex justify-between text-[12px] text-muted">
          <span>{points[0]!.label}</span>
          <span className={cn(points.length < 5 && "hidden")}>{points[Math.floor((points.length - 1) / 2)]!.label}</span>
          <span>{points.at(-1)!.label}</span>
        </div>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {points.map((point, index) => (
            <tr key={index}>
              <th scope="row">{point.label}</th>
              <td>{show(point.value, unit)}</td>
              <td>{point.bad ? `${badLabel}: ${point.bad}` : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** The next round number above the peak, so that the axis reads 200 and not 187. */
function nice(value: number): number {
  const size = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 3, 4, 5, 7.5, 10].map((step) => step * size).find((step) => step >= value)!;
}
