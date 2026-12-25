import type { MonitorKind, MonitorState } from "@/lib/ops/options";

/* What a result means. No server imports here: the forms and the tests read it too. */

export const DNS_TYPES = ["A", "AAAA", "CNAME", "MX", "NS", "TXT"] as const;
export type DnsType = (typeof DNS_TYPES)[number];

export type MonitorConfig = {
  method?: "GET" | "HEAD";
  /** "200-399" or "200,204". Empty accepts everything below 400. */
  expectStatus?: string;
  keyword?: string;
  /** The page is healthy when the keyword is NOT there. */
  keywordAbsent?: boolean;
  followRedirects?: boolean;
  /** Off only for internal hosts with a self-signed certificate. */
  verifyTls?: boolean;
  certWarnDays?: number;
  dnsType?: DnsType;
  dnsExpect?: string;
  /** How late a heartbeat may be before it counts as missed. */
  graceSeconds?: number;
};

export const DEFAULT_CERT_WARN_DAYS = 21;
const CERT_CRITICAL_DAYS = 7;
const DAY_MS = 86_400_000;

export type CheckResult = { ok: boolean; latencyMs: number | null; detail: string | null; certExpiresAt?: Date | null; certIssuer?: string | null };

export function statusAccepted(status: number, expected?: string): boolean {
  const ranges = (expected ?? "")
    .split(",")
    .map((part) => /^\s*(\d{3})\s*(?:-\s*(\d{3})\s*)?$/.exec(part))
    .filter((match) => match !== null);
  if (ranges.length === 0) return status >= 200 && status < 400;
  return ranges.some(([, from, to]) => status >= Number(from) && status <= Number(to ?? from));
}

/** "db-1:5432", "[2001:db8::1]:5432" → its two halves. */
export function parseHostPort(target: string, fallbackPort?: number): { host: string; port: number } | null {
  const match = /^(?:\[([0-9a-f:.]+)\]|([^\s:/[\]]+))(?::(\d{1,5}))?$/i.exec(target.trim());
  if (!match) return null;
  const port = match[3] ? Number(match[3]) : fallbackPort;
  return port && port > 0 && port < 65_536 ? { host: (match[1] ?? match[2])!, port } : null;
}

/** Null when the target fits the kind, otherwise what is wrong with it. */
export function targetProblem(kind: MonitorKind, target: string): string | null {
  if (kind === "heartbeat") return null;
  if (kind === "http") {
    try {
      const url = new URL(target);
      if (url.username || url.password) return "Do not put a password into the address";
      return url.protocol === "http:" || url.protocol === "https:" ? null : "Must be an http(s) link";
    } catch {
      return "Must be an http(s) link";
    }
  }
  if (kind === "dns") return /^(?=.{1,253}\.?$)[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?)*\.?$/i.test(target.trim()) ? null : "Must be a host name";
  return parseHostPort(target, kind === "tls" ? 443 : undefined) ? null : "Must be host:port";
}

type Standing = { state: MonitorState; streak: number };

/**
 * `streak` counts results that contradict the current state. The state flips to
 * down after `failuresToAlert` of them, and back up after two good ones, so that
 * a flapping host does not page once a minute. From `pending` one good result is enough.
 */
export function nextStanding(current: Standing, ok: boolean, failuresToAlert: number): Standing & { changed: boolean } {
  if (ok === (current.state === "up") && current.state !== "pending") return { state: current.state, streak: 0, changed: false };
  if (current.state === "pending" && ok) return { state: "up", streak: 0, changed: true };
  const streak = current.streak + 1;
  const needed = ok ? Math.min(2, failuresToAlert) : failuresToAlert;
  if (streak < needed) return { state: current.state, streak, changed: false };
  return { state: ok ? "up" : "down", streak: 0, changed: true };
}

export function daysLeft(until: Date | string, now = new Date()): number {
  return Math.floor((new Date(until).getTime() - now.getTime()) / DAY_MS);
}

export function certSeverity(expiresAt: Date | string | null, warnDays = DEFAULT_CERT_WARN_DAYS, now = new Date()): "critical" | "warning" | null {
  if (!expiresAt) return null;
  const days = daysLeft(expiresAt, now);
  if (days < CERT_CRITICAL_DAYS) return "critical";
  return days < warnDays ? "warning" : null;
}

/** Share of good results in percent, cut (not rounded) so that 99.996 is never shown as 100. */
export function uptimePercent(total: number, failed: number): number | null {
  return total === 0 ? null : Math.floor(((total - failed) / total) * 100_000) / 1000;
}

export function formatPercent(value: number | null, digits = 2): string {
  if (value === null) return "–";
  const factor = 10 ** digits;
  return `${(Math.floor(value * factor + 1e-9) / factor).toFixed(value === 100 ? 0 : digits)}%`;
}
