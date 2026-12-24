import { createHash } from "node:crypto";

/**
 * Turns whatever a monitoring system posts into one flat shape. Pure and
 * defensive: a malformed entry is skipped, never thrown, because the sender
 * will simply retry the same broken payload forever.
 */

export type NormalizedAlert = {
  fingerprint: string;
  title: string;
  description: string | null;
  severity: "critical" | "warning" | "info";
  status: "firing" | "resolved";
  labels: Record<string, string>;
  startsAt: Date | null;
};

const MAX_ALERTS = 500;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 500): string | null => {
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

function flatLabels(value: unknown): Record<string, string> {
  if (!isObject(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value).slice(0, 60)) {
    const v = text(raw, 300);
    if (v !== null) out[key.slice(0, 80)] = v;
  }
  return out;
}

export function normalizeSeverity(raw: unknown): NormalizedAlert["severity"] {
  const value = String(raw ?? "").trim().toLowerCase();
  if (/^(critical|crit|disaster|high|fatal|emergency|page|p1|p2|sev1|sev2|error|5|4)$/.test(value)) return "critical";
  if (/^(info|information|informational|notice|not classified|low|ok|none|p5|sev4|0|1)$/.test(value)) return "info";
  return "warning";
}

function normalizeStatus(raw: unknown): NormalizedAlert["status"] {
  const value = String(raw ?? "").trim().toLowerCase();
  return /^(resolved|ok|recovered|recovery|normal|closed|clear|cleared|0)$/.test(value) ? "resolved" : "firing";
}

/** Prometheus sends "0001-01-01T00:00:00Z" for "unset". */
function parseDate(raw: unknown): Date | null {
  const value = text(raw, 60);
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date.getUTCFullYear() < 2000 ? null : date;
}

export function fingerprintOf(parts: Record<string, string>): string {
  const canonical = Object.keys(parts)
    .sort()
    .map((key) => `${key}=${parts[key]}`)
    .join("\n");
  return createHash("sha256").update(canonical).digest("hex").slice(0, 32);
}

/** Alertmanager webhook v4. Grafana's unified alerting uses the same envelope. */
function fromAlertmanager(payload: Json): NormalizedAlert[] {
  const list = Array.isArray(payload.alerts) ? payload.alerts : [];
  return list.filter(isObject).map((alert) => {
    const labels = flatLabels(alert.labels);
    const annotations = flatLabels(alert.annotations);
    const name = labels.alertname ?? text(payload.title, 200) ?? "Alert";
    return {
      fingerprint: text(alert.fingerprint, 80) ?? fingerprintOf(labels),
      title: annotations.summary ?? annotations.title ?? name,
      description: annotations.description ?? annotations.message ?? null,
      severity: normalizeSeverity(labels.severity ?? labels.priority),
      status: normalizeStatus(alert.status ?? payload.status),
      labels,
      startsAt: parseDate(alert.startsAt),
    };
  });
}

/** Zabbix webhook media type; field names follow its documented macros. */
function fromZabbix(payload: Json): NormalizedAlert[] {
  const title = text(payload.event_name ?? payload.subject ?? payload.trigger_name, 200);
  if (!title) return [];
  const host = text(payload.host ?? payload.host_name, 200);
  const eventId = text(payload.event_id ?? payload.trigger_id, 80);
  const labels = flatLabels({
    ...(isObject(payload.tags) ? payload.tags : {}),
    ...(host ? { host } : {}),
    ...(payload.host_ip ? { ip: payload.host_ip } : {}),
    ...(payload.trigger_id ? { trigger_id: payload.trigger_id } : {}),
  });
  // {EVENT.VALUE} is 1 for a problem and 0 for a recovery.
  const recovered = text(payload.event_value) === "0" || normalizeStatus(payload.status ?? "problem") === "resolved";
  return [
    {
      fingerprint: eventId ?? fingerprintOf({ title, host: host ?? "" }),
      title: host && !title.includes(host) ? `${host}: ${title}` : title,
      description: text(payload.message ?? payload.event_opdata, 2000),
      severity: normalizeSeverity(payload.severity ?? payload.event_severity),
      status: recovered ? "resolved" : "firing",
      labels,
      startsAt: parseDate(payload.event_datetime),
    },
  ];
}

/** `{ title, severity, status, key, labels }`, or an array of those under `alerts`. */
function fromGeneric(payload: unknown): NormalizedAlert[] {
  const list = Array.isArray(payload) ? payload : isObject(payload) && Array.isArray(payload.alerts) ? payload.alerts : [payload];
  const out: NormalizedAlert[] = [];
  for (const item of list) {
    if (!isObject(item)) continue;
    const title = text(item.title ?? item.name ?? item.summary, 200);
    if (!title) continue;
    const labels = flatLabels(item.labels);
    for (const key of ["service", "host"] as const) {
      const value = text(item[key], 200);
      if (value && !labels[key]) labels[key] = value;
    }
    out.push({
      fingerprint: text(item.key ?? item.fingerprint ?? item.dedup_key, 120) ?? fingerprintOf({ title, ...labels }),
      title,
      description: text(item.description ?? item.message, 2000),
      severity: normalizeSeverity(item.severity),
      status: normalizeStatus(item.status),
      labels,
      startsAt: parseDate(item.startsAt ?? item.starts_at),
    });
  }
  return out;
}

export function normalizePayload(kind: string, payload: unknown): NormalizedAlert[] {
  const alerts =
    (kind === "alertmanager" || kind === "grafana") && isObject(payload)
      ? fromAlertmanager(payload)
      : kind === "zabbix" && isObject(payload)
        ? fromZabbix(payload)
        : fromGeneric(payload);
  // One payload may carry the same alert twice; the last state wins.
  const unique = new Map<string, NormalizedAlert>();
  for (const alert of alerts.slice(0, MAX_ALERTS)) unique.set(alert.fingerprint, alert);
  return [...unique.values()];
}
