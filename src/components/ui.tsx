import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const ACCENTS: Record<string, string> = {
  cyan: "from-cyan-400/80 to-sky-500/60 text-cyan-50",
  violet: "from-violet-400/80 to-fuchsia-500/60 text-violet-50",
  emerald: "from-emerald-400/80 to-teal-500/60 text-emerald-50",
  amber: "from-amber-300/80 to-orange-500/60 text-amber-50",
  rose: "from-rose-400/80 to-pink-500/60 text-rose-50",
};

export function Avatar({
  name,
  accent = "cyan",
  size = 32,
  className,
}: {
  name: string | null | undefined;
  accent?: string | null;
  size?: number;
  className?: string;
}) {
  const initials = (name ?? "?")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br font-semibold ring-1 ring-white/10",
        ACCENTS[accent ?? "cyan"] ?? ACCENTS.cyan,
        className,
      )}
    >
      {initials || "?"}
    </span>
  );
}

export function Chip({
  children,
  className,
  dot,
}: {
  children: ReactNode;
  className?: string;
  dot?: string;
}) {
  return (
    <span className={cn("chip ring-1", className)}>
      {dot ? <span className={cn("size-1.5 rounded-full", dot)} /> : null}
      {children}
    </span>
  );
}

export function Panel({
  children,
  className,
  hover,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
  as?: "div" | "section" | "article" | "li";
}) {
  return (
    <Tag className={cn("panel", hover && "panel-hover", className)}>{children}</Tag>
  );
}

export function PanelHeader({
  title,
  subtitle,
  action,
  icon,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 border-b border-line/80 px-5 py-4",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {icon ? (
          <span className="mt-0.5 flex size-8 items-center justify-center rounded-lg bg-accent/10 text-accent ring-1 ring-accent/20">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-ink">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs text-faint">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "default",
  icon,
  children,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "ok" | "warn" | "danger" | "accent";
  icon?: ReactNode;
  children?: ReactNode;
}) {
  const toneMap = {
    default: "text-ink",
    ok: "text-emerald-300",
    warn: "text-amber-300",
    danger: "text-rose-300",
    accent: "text-accent",
  };
  return (
    <div className="panel panel-hover group overflow-hidden p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="label">{label}</span>
        {icon ? (
          <span className="text-faint transition-colors group-hover:text-accent">{icon}</span>
        ) : null}
      </div>
      <div className={cn("mt-3 font-mono text-[26px] leading-none font-semibold", toneMap[tone])}>
        {value}
      </div>
      {hint ? <div className="mt-2 text-xs text-faint">{hint}</div> : null}
      {children}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      {icon ? (
        <span className="flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-faint ring-1 ring-line">
          {icon}
        </span>
      ) : null}
      <div>
        <p className="text-sm font-semibold text-ink">{title}</p>
        {description ? <p className="mt-1 max-w-sm text-xs text-faint">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function StatusDot({ className, pulse }: { className?: string; pulse?: boolean }) {
  return (
    <span className="relative inline-flex size-2">
      <span className={cn("absolute inset-0 rounded-full", className)} />
      {pulse ? (
        <span className={cn("absolute inset-0 animate-breathe rounded-full", className)} />
      ) : null}
    </span>
  );
}

export function Sparkline({
  data,
  className,
  stroke = "#22d3ee",
  height = 40,
}: {
  data: number[];
  className?: string;
  stroke?: string;
  height?: number;
}) {
  if (!data.length) return null;
  const max = Math.max(...data, 1);
  const width = 100;
  const step = data.length > 1 ? width / (data.length - 1) : width;
  const points = data.map((d, i) => [i * step, height - (d / max) * (height - 4) - 2]);
  const line = points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const area = `0,${height} ${line} ${width},${height}`;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn("w-full", className)}
      style={{ height }}
    >
      <defs>
        <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.35" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill="url(#spark-fill)" />
      <polyline
        points={line}
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function BarTrend({ data }: { data: { day: string; total: number; major: number }[] }) {
  const max = Math.max(...data.map((d) => d.total), 1);
  return (
    <div className="flex h-24 items-end gap-[3px]">
      {data.map((d) => (
        <div key={d.day} className="group relative flex h-full flex-1 items-end">
          <div
            className="w-full rounded-t-[3px] bg-gradient-to-t from-cyan-500/15 to-cyan-400/60 transition-all duration-500 group-hover:to-accent"
            style={{ height: `${Math.max(4, (d.total / max) * 100)}%` }}
          >
            {d.major > 0 ? (
              <div
                className="w-full rounded-t-[3px] bg-gradient-to-t from-rose-500/40 to-rose-400"
                style={{ height: `${(d.major / Math.max(d.total, 1)) * 100}%` }}
              />
            ) : null}
          </div>
          <span className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 rounded-md border border-line bg-canvas-2 px-2 py-1 font-mono text-[10px] whitespace-nowrap text-ink group-hover:block">
            {d.day.slice(5)} · {d.total}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-faint">
      {children}
    </kbd>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-line/70 pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <p className="label mb-2">{eyebrow}</p> : null}
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-[13.5px] text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
