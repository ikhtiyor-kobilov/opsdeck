import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/['"`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

export function formatDateTime(value: Date | string | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
}

export function formatDate(value: Date | string | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function toInputValue(value: Date | string | null | undefined) {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toISOString().slice(0, 16);
}

export function relativeTime(value: Date | string | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  const diff = Date.now() - d.getTime();
  const abs = Math.abs(diff);
  const future = diff < 0;
  const units: [number, string][] = [
    [1000 * 60 * 60 * 24 * 30, "mo"],
    [1000 * 60 * 60 * 24, "d"],
    [1000 * 60 * 60, "h"],
    [1000 * 60, "m"],
    [1000, "s"],
  ];
  for (const [ms, label] of units) {
    if (abs >= ms) {
      const amount = Math.floor(abs / ms);
      return future ? `in ${amount}${label}` : `${amount}${label} ago`;
    }
  }
  return "just now";
}

export function durationBetween(
  start: Date | string | null | undefined,
  end: Date | string | null | undefined,
) {
  if (!start) return "—";
  const s = typeof start === "string" ? new Date(start) : start;
  const e = end
    ? typeof end === "string"
      ? new Date(end)
      : end
    : new Date();
  const total = Math.max(0, Math.floor((e.getTime() - s.getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (h > 0) return `${h}h ${pad(m)}m`;
  if (m > 0) return `${m}m ${pad(sec)}s`;
  return `${sec}s`;
}

export const SEVERITY = {
  sev1: {
    label: "SEV1",
    title: "Critical",
    className: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
    dot: "bg-rose-400",
    rank: 1,
  },
  sev2: {
    label: "SEV2",
    title: "High",
    className: "bg-orange-500/15 text-orange-300 ring-orange-500/30",
    dot: "bg-orange-400",
    rank: 2,
  },
  sev3: {
    label: "SEV3",
    title: "Moderate",
    className: "bg-amber-400/15 text-amber-300 ring-amber-400/30",
    dot: "bg-amber-300",
    rank: 3,
  },
  sev4: {
    label: "SEV4",
    title: "Low",
    className: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
    dot: "bg-sky-400",
    rank: 4,
  },
} as const;

export type SeverityKey = keyof typeof SEVERITY;

export const INCIDENT_STATUS = {
  open: { label: "Open", className: "bg-rose-500/15 text-rose-300 ring-rose-500/30", dot: "bg-rose-400" },
  investigating: {
    label: "Investigating",
    className: "bg-amber-400/15 text-amber-300 ring-amber-400/30",
    dot: "bg-amber-300",
  },
  identified: {
    label: "Identified",
    className: "bg-violet-500/15 text-violet-300 ring-violet-500/30",
    dot: "bg-violet-400",
  },
  monitoring: {
    label: "Monitoring",
    className: "bg-cyan-500/15 text-cyan-300 ring-cyan-500/30",
    dot: "bg-cyan-400",
  },
  resolved: {
    label: "Resolved",
    className: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
    dot: "bg-emerald-400",
  },
} as const;

export type IncidentStatusKey = keyof typeof INCIDENT_STATUS;

export const SERVICE_STATUS = {
  operational: { label: "Operational", className: "text-emerald-300", dot: "bg-emerald-400" },
  degraded: { label: "Degraded", className: "text-amber-300", dot: "bg-amber-300" },
  partial_outage: { label: "Partial outage", className: "bg-orange-500/15 text-orange-300 ring-orange-500/30", dot: "bg-orange-400" },
  major_outage: { label: "Major outage", className: "bg-rose-500/15 text-rose-300 ring-rose-500/30", dot: "bg-rose-400" },
  maintenance: { label: "Maintenance", className: "text-sky-300", dot: "bg-sky-400" },
} as const;

export type ServiceStatusKey = keyof typeof SERVICE_STATUS;

export const TIERS = {
  critical: { label: "Tier 1 · Critical", className: "text-rose-300" },
  high: { label: "Tier 2 · High", className: "text-orange-300" },
  medium: { label: "Tier 3 · Medium", className: "text-cyan-300" },
  low: { label: "Tier 4 · Low", className: "text-slate-300" },
} as const;

export const RUNBOOK_STATUS = {
  draft: { label: "Draft", className: "bg-slate-500/15 text-slate-300 ring-slate-500/30" },
  published: { label: "Published", className: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" },
  deprecated: { label: "Deprecated", className: "bg-orange-500/15 text-orange-300 ring-orange-500/30" },
} as const;

export const ROLE_LABEL = {
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
} as const;

export const SEVERITY_ORDER: SeverityKey[] = ["sev1", "sev2", "sev3", "sev4"];
export const INCIDENT_STATUS_ORDER: IncidentStatusKey[] = [
  "open",
  "investigating",
  "identified",
  "monitoring",
  "resolved",
];
