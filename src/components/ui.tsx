import { Fragment, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ACCENTS, cn, initials } from "@/lib/utils";

export function Avatar({ name, accent = "cyan", size = 32, className }: { name: string | null | undefined; accent?: string | null; size?: number; className?: string }) {
  return (
    <span
      style={{ width: size, height: size, fontSize: size * 0.38, borderRadius: size > 28 ? 6 : 4 }}
      className={cn("figure inline-flex shrink-0 items-center justify-center leading-none text-white", ACCENTS[accent ?? "cyan"] ?? ACCENTS.cyan, className)}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function Chip({ children, className, dot }: { children: ReactNode; className?: string; dot?: string }) {
  return (
    <span className={cn("chip ring-1", className)}>
      {dot ? <span className={cn("size-2 rounded-full", dot)} /> : null}
      {children}
    </span>
  );
}

export function Panel({ children, className, as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "article" | "li" }) {
  return <Tag className={cn("panel", className)}>{children}</Tag>;
}

export function PanelHeader({ title, subtitle, action, className }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line min-h-11 px-4 py-2", className)}>
      <div className="min-w-0">
        <h2 className="text-[14px]">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

const TONES = {
  default: "text-ink",
  ok: "text-ok",
  warn: "text-warn",
  danger: "text-danger",
} as const;

export type Readout = { label: string; value: ReactNode; hint?: ReactNode; tone?: keyof typeof TONES; href?: string };

/** A row of readings in one panel, separated by rules instead of boxed one by one. */
export function Readouts({ items, className }: { items: Readout[]; className?: string }) {
  return (
    <dl className={cn("panel grid grid-cols-2 overflow-hidden sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]", className)}>
      {items.map((item) => (
        <div key={item.label} className={cn("relative -mb-px -mr-px border-b border-r border-line px-4 py-3", item.href && "transition-colors hover:bg-surface-2")}>
          <dt className="label">
            {item.href ? (
              <Link href={item.href} className="stretched">
                {item.label}
              </Link>
            ) : (
              item.label
            )}
          </dt>
          <dd className={cn("reading mt-1 text-[26px] leading-8", TONES[item.tone ?? "default"])}>{item.value}</dd>
          {item.hint ? <dd className="mt-0.5 text-[13px] text-muted">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 px-5 py-9">
      <div>
        <p className="text-[14px] font-semibold">{title}</p>
        {description ? <p className="mt-1 max-w-[62ch] text-[14px] text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Trend line for a reading. `min`/`max` shade the allowed band when given. */
export function Sparkline({ data, width = 96, height = 28, min, max, className }: { data: number[]; width?: number; height?: number; min?: number | null; max?: number | null; className?: string }) {
  if (data.length < 2) return null;
  const known = [...data, ...(min ?? null) !== null ? [min as number] : [], ...(max ?? null) !== null ? [max as number] : []];
  const low = Math.min(...known);
  const high = Math.max(...known);
  const span = high - low || 1;
  const y = (value: number) => 3 + (1 - (value - low) / span) * (height - 6);
  const x = (index: number) => (index / (data.length - 1)) * (width - 6) + 3;
  const last = data.length - 1;
  const top = y(max ?? high);
  const bottom = y(min ?? low);
  const banded = (min ?? null) !== null || (max ?? null) !== null;
  return (
    <svg width={width} height={height} className={cn("shrink-0", className)} aria-hidden>
      {banded ? <rect x="0" y={top} width={width} height={Math.max(bottom - top, 1)} className="fill-safe/20" /> : null}
      <polyline points={data.map((value, index) => `${x(index)},${y(value)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx={x(last)} cy={y(data[last]!)} r="2.5" fill="currentColor" />
    </svg>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="figure rounded-tag border border-line bg-surface-2 px-1.5 text-[12px] leading-5 text-muted">{children}</kbd>;
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <h1 className="text-[24px]">{title}</h1>
        {description ? <p className="mt-1 max-w-[72ch] text-[14px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div> : null}
    </header>
  );
}

/** A share as a bar. The number itself belongs next to it. */
export function Meter({ value, tone, label, className }: { value: number; tone?: "ok" | "warn" | "danger"; label: string; className?: string }) {
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const color = tone === "danger" ? "var(--color-fire)" : tone === "warn" ? "var(--color-solar)" : undefined;
  return (
    <span role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className={cn("meter", className)} style={color ? ({ "--tone": color } as CSSProperties) : undefined}>
      <span style={{ width: `${percent}%` }} />
    </span>
  );
}

/** Name and value pairs of a record. Pairs without a value are left out. */
export function Facts({ items, className }: { items: [label: ReactNode, value: ReactNode][]; className?: string }) {
  return (
    <dl className={cn("facts", className)}>
      {items
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([label, value], index) => (
          <Fragment key={index}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
    </dl>
  );
}
