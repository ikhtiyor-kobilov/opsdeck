"use client";

import { useState } from "react";

/** One count per day. The heading reads out the day under the pointer, and the total otherwise. */
export function DayBars({ title, dayLabel, data }: { title: string; dayLabel: string; data: { label: string; value: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const peak = Math.max(...data.map((day) => day.value), 1);
  const total = data.reduce((sum, day) => sum + day.value, 0);
  const shown = active === null ? null : data[active]!;
  const middle = Math.floor((data.length - 1) / 2);
  return (
    <figure className="flex h-full flex-col px-4 py-3">
      <figcaption className="flex items-baseline justify-between gap-4">
        <h2 className="text-[16px]">{title}</h2>
        <p className="text-[13px] text-muted">
          {shown ? `${shown.label} ` : ""}
          <span className="figure text-[20px] text-ink">{shown ? shown.value : total}</span>
        </p>
      </figcaption>
      <div className="relative mt-3 flex min-h-32 flex-1 flex-col" aria-hidden onPointerLeave={() => setActive(null)}>
        <span className="figure absolute right-0 top-0 -translate-y-full text-[12px] text-muted">{peak}</span>
        <div className="flex flex-1 items-stretch border-b border-line-strong border-t border-t-line">
          {data.map((day, index) => (
            <div key={index} className="flex flex-1 items-end px-px" onPointerEnter={() => setActive(index)}>
              <div className="w-full max-w-6 rounded-t-tag bg-accent transition-opacity" style={{ height: `${(day.value / peak) * 100}%`, opacity: active === null || active === index ? 1 : 0.45 }} />
            </div>
          ))}
        </div>
        <div className="figure mt-1 flex justify-between text-[12px] text-muted">
          <span>{data[0]?.label}</span>
          <span>{data[middle]?.label}</span>
          <span>{data.at(-1)?.label}</span>
        </div>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th>{dayLabel}</th>
            <th>{title}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((day, index) => (
            <tr key={index}>
              <td>{day.label}</td>
              <td>{day.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
