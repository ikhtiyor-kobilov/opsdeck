import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Fits the integer keys of the database; anything larger would be an SQL error, not "not found". */
export const isId = (value: number) => Number.isInteger(value) && value > 0 && value <= 2_147_483_647;

const CYRILLIC: Record<string, string> = Object.fromEntries(
  "а:a б:b в:v г:g д:d е:e ё:yo ж:j з:z и:i й:y к:k л:l м:m н:n о:o п:p р:r с:s т:t у:u ф:f х:x ц:ts ч:ch ш:sh щ:sch ъ: ы:i ь: э:e ю:yu я:ya ў:o қ:q ғ:g ҳ:h"
    .split(" ")
    .map((pair) => pair.split(":") as [string, string]),
);

/** Address part for a name. Uzbek and Russian Cyrillic is transliterated; a name with nothing usable still gets an address. */
export function slugify(value: string) {
  const slug = value
    .toLowerCase()
    .replace(/[\u0400-\u04ff]/g, (letter) => CYRILLIC[letter] ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'"`‘’ʻʼ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return slug || Math.random().toString(36).slice(2, 10);
}

export function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

/** For audit text, which is stored once and read by people in any zone. */
export function formatDateTime(value: Date | string | null | undefined) {
  if (!value) return "–";
  return `${new Date(value).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function formatSeconds(seconds: number | null) {
  if (seconds === null) return "–";
  const total = Math.max(0, Math.floor(seconds));
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${pad(m)}m`;
  if (m > 0) return `${m}m ${pad(total % 60)}s`;
  return `${total}s`;
}

export function durationBetween(start: Date | string, end: Date | string) {
  return formatSeconds((new Date(end).getTime() - new Date(start).getTime()) / 1000);
}

export function initials(name: string | null | undefined) {
  return (
    (name ?? "")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

/** The colour a person picks for their initials. All of them carry white text. */
export const ACCENTS: Record<string, string> = {
  cyan: "bg-[#2b6573]",
  violet: "bg-[#5a4f8a]",
  emerald: "bg-[#2d6a53]",
  amber: "bg-[#7a5524]",
  rose: "bg-[#84435c]",
};

/* Status looks. Every text label comes from the dictionary, except the SEV codes. */

export const SEVERITY = {
  sev1: { label: "SEV1", className: "bg-fire text-white ring-transparent" },
  sev2: { label: "SEV2", className: "bg-alarm/15 text-hot ring-alarm/50" },
  sev3: { label: "SEV3", className: "bg-solar/15 text-warn ring-solar/45" },
  sev4: { label: "SEV4", className: "bg-surface-2 text-ink ring-line-strong/60" },
} as const;
export type SeverityKey = keyof typeof SEVERITY;

export const INCIDENT_STATUS = {
  open: { className: "bg-fire/15 text-danger ring-fire/50", text: "text-danger", dot: "bg-fire" },
  investigating: { className: "bg-alarm/15 text-hot ring-alarm/50", text: "text-hot", dot: "bg-alarm" },
  identified: { className: "bg-solar/15 text-warn ring-solar/45", text: "text-warn", dot: "bg-solar" },
  monitoring: { className: "bg-caution/15 text-info ring-caution/50", text: "text-info", dot: "bg-caution" },
  resolved: { className: "bg-safe/15 text-ok ring-safe/50", text: "text-ok", dot: "bg-safe" },
} as const;
export type IncidentStatusKey = keyof typeof INCIDENT_STATUS;

export const DEPLOYMENT_LOOK = {
  in_progress: "bg-caution/15 text-info ring-caution/50",
  succeeded: "bg-safe/15 text-ok ring-safe/50",
  failed: "bg-fire text-white ring-transparent",
  rolled_back: "bg-alarm/15 text-hot ring-alarm/50",
} as const;

export const SERVICE_STATUS = {
  operational: { className: "text-ok", dot: "bg-safe" },
  degraded: { className: "text-warn", dot: "bg-solar" },
  partial_outage: { className: "text-hot", dot: "bg-alarm" },
  major_outage: { className: "text-danger", dot: "bg-fire" },
  maintenance: { className: "text-info", dot: "bg-caution" },
} as const;
export type ServiceStatusKey = keyof typeof SERVICE_STATUS;

export const TIER_KEYS = ["critical", "high", "medium", "low"] as const;

export const RUNBOOK_STATUS = {
  draft: { className: "bg-surface-2 text-ink ring-line-strong/60" },
  published: { className: "bg-safe/15 text-ok ring-safe/50" },
  deprecated: { className: "bg-alarm/15 text-hot ring-alarm/50" },
} as const;

export const ALERT_SEVERITY = {
  critical: "bg-fire text-white ring-transparent",
  warning: "bg-solar/15 text-warn ring-solar/45",
  info: "bg-surface-2 text-ink ring-line-strong/60",
} as const;

export const ALERT_STATUS = {
  firing: "bg-fire/15 text-danger ring-fire/50",
  acknowledged: "bg-solar/15 text-warn ring-solar/45",
  suppressed: "bg-caution/15 text-info ring-caution/50",
  resolved: "bg-safe/15 text-ok ring-safe/50",
} as const;

export const CHANGE_STATUS = {
  draft: "bg-surface-2 text-ink ring-line-strong/60",
  pending_approval: "bg-solar/15 text-warn ring-solar/45",
  approved: "bg-safe/15 text-ok ring-safe/50",
  rejected: "bg-fire/15 text-danger ring-fire/50",
  in_progress: "bg-caution/15 text-info ring-caution/50",
  completed: "bg-safe/15 text-ok ring-safe/50",
  failed: "bg-fire text-white ring-transparent",
  cancelled: "bg-surface-2 text-muted ring-line-strong/60",
} as const;

export const RISK = {
  low: "bg-surface-2 text-ink ring-line-strong/60",
  medium: "bg-solar/15 text-warn ring-solar/45",
  high: "bg-fire/15 text-danger ring-fire/50",
} as const;

export const SEVERITY_ORDER: SeverityKey[] = ["sev1", "sev2", "sev3", "sev4"];
export const INCIDENT_STATUS_ORDER: IncidentStatusKey[] = [
  "open",
  "investigating",
  "identified",
  "monitoring",
  "resolved",
];

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  return bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
