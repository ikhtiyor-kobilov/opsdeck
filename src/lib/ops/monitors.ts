import { and, asc, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { assets, monitorChecks, monitorHours, monitors, services, slos, type Monitor } from "@/db/schema";
import { background } from "@/lib/background";
import { clearOwnAlertsExcept, syncAlert } from "@/lib/ops/alerts";
import { DEFAULT_CERT_WARN_DAYS, certSeverity, daysLeft, nextStanding, type CheckResult } from "@/lib/ops/monitor-rules";
import { probe } from "@/lib/ops/probe";
import { newToken } from "@/lib/security";
import { createHash } from "node:crypto";

/** Running the checks and storing what they found. */

/** Checks in flight at once. A few slow hosts must not hold up the rest. */
const MAX_IN_FLIGHT = 25;
/** After a restart, scripts get this long to report before their silence counts. */
const HEARTBEAT_WARMUP_SECONDS = 120;
const DEFAULT_GRACE_SECONDS = 300;

const state = globalThis as typeof globalThis & { __opscraftProbes?: Set<number> };
const inFlight = (state.__opscraftProbes ??= new Set<number>());

export const hashHeartbeat = (token: string) => createHash("sha256").update(token).digest("hex");
export function newHeartbeat() {
  const token = `odh_${newToken(20)}`;
  return { token, hash: hashHeartbeat(token) };
}

const seconds = (value: number) => sql`make_interval(secs => ${value})`;

/** Stores one result: the raw line, the hourly sum, the SLOs that count it, and the standing of the monitor. */
export async function recordResult(monitor: Monitor, result: CheckResult) {
  const outcome = await db.transaction(async (tx) => {
    // The row is locked, so two results of the same monitor cannot both decide that it has just gone down.
    const [current] = await tx.select().from(monitors).where(eq(monitors.id, monitor.id)).for("update");
    if (!current) return null;
    const now = new Date();
    const standing = nextStanding(current, result.ok, current.failuresToAlert);
    await tx.insert(monitorChecks).values({ monitorId: current.id, at: now, ok: result.ok, latencyMs: result.latencyMs, detail: result.detail });
    await tx
      .insert(monitorHours)
      .values({ monitorId: current.id, hour: sql`date_trunc('hour', now())`, total: 1, failed: result.ok ? 0 : 1, latencySum: result.latencyMs ?? 0 })
      .onConflictDoUpdate({
        target: [monitorHours.monitorId, monitorHours.hour],
        set: { total: sql`${monitorHours.total} + 1`, failed: sql`${monitorHours.failed} + excluded.failed`, latencySum: sql`${monitorHours.latencySum} + excluded.latency_sum` },
      });
    await tx.execute(sql`
      insert into slo_buckets (slo_id, at, good, total)
      select id, date_trunc('minute', now()), case when ${result.ok}::boolean and (latency_ms is null or ${result.latencyMs}::int <= latency_ms) then 1 else 0 end, 1
      from ${slos} where ${slos.monitorId} = ${current.id} order by id
      on conflict (slo_id, at) do update set good = slo_buckets.good + excluded.good, total = slo_buckets.total + 1`);
    const [updated] = await tx
      .update(monitors)
      .set({
        state: standing.state,
        streak: standing.streak,
        ...(standing.changed ? { stateSince: now } : {}),
        lastCheckAt: now,
        lastError: result.ok ? null : result.detail,
        lastLatencyMs: result.latencyMs,
        ...(result.certExpiresAt === undefined ? {} : { certExpiresAt: result.certExpiresAt, certIssuer: result.certIssuer ?? null }),
      })
      .where(eq(monitors.id, current.id))
      .returning();
    return { monitor: updated!, changed: standing.changed };
  });
  if (!outcome) return;
  if (outcome.monitor.state === "down") await syncAlert("monitor", monitor.id, downAlert(outcome.monitor));
  else if (outcome.changed) await syncAlert("monitor", monitor.id, null);
}

function downAlert(monitor: Monitor) {
  return {
    title: monitor.kind === "heartbeat" ? `No signal from ${monitor.name}` : `${monitor.name} is down`,
    description: [monitor.target, monitor.lastError].filter(Boolean).join(": ") || null,
    severity: monitor.severity,
    serviceId: monitor.serviceId,
    labels: { monitor: monitor.name, kind: monitor.kind },
  };
}

async function runOne(monitor: Monitor) {
  try {
    await recordResult(monitor, monitor.kind === "heartbeat" ? { ok: false, latencyMs: null, detail: "No signal in time" } : await probe(monitor));
  } finally {
    inFlight.delete(monitor.id);
  }
}

/**
 * Takes the monitors that are due and starts them without waiting for the answers.
 * Moving `next_check_at` is the claim, so a second instance finds nothing to do.
 */
export async function runDueMonitors() {
  const room = MAX_IN_FLIGHT - inFlight.size;
  if (room <= 0) return;
  const due = await db
    .update(monitors)
    .set({ nextCheckAt: sql`now() + make_interval(secs => ${monitors.intervalSeconds})` })
    .where(
      sql`${monitors.id} in (
        select id from ${monitors} where active and next_check_at <= now()
          and (kind <> 'heartbeat' or (last_check_at is not null and ${process.uptime() > HEARTBEAT_WARMUP_SECONDS}))
        order by next_check_at limit ${room} for update skip locked)`,
    )
    .returning();
  for (const monitor of due) {
    if (inFlight.has(monitor.id)) continue;
    inFlight.add(monitor.id);
    background(`monitor ${monitor.id}`, () => runOne(monitor));
  }
}

/** Looked up before anything is written, so a guessed token leaves no trace in the database. */
export async function heartbeatOf(token: string): Promise<number | null> {
  const [row] = await db.select({ id: monitors.id }).from(monitors).where(and(eq(monitors.heartbeatHash, hashHeartbeat(token)), eq(monitors.active, true))).limit(1);
  return row?.id ?? null;
}

/** A script says that it ran. False when no heartbeat has this address. */
export async function receiveHeartbeat(token: string, ok: boolean, detail: string | null): Promise<boolean> {
  const [monitor] = await db
    .update(monitors)
    .set({ nextCheckAt: sql`now() + make_interval(secs => ${monitors.intervalSeconds} + coalesce((${monitors.config} ->> 'graceSeconds')::int, ${DEFAULT_GRACE_SECONDS}))` })
    .where(and(eq(monitors.heartbeatHash, hashHeartbeat(token)), eq(monitors.active, true)))
    .returning();
  if (!monitor) return false;
  await recordResult(monitor, { ok, latencyMs: null, detail });
  return true;
}

/** Certificates near their end, and alerts whose monitor no longer needs one. */
export async function sweepMonitorAlerts() {
  const rows = await db.select().from(monitors).where(eq(monitors.active, true));
  const expiring: number[] = [];
  for (const monitor of rows) {
    const severity = certSeverity(monitor.certExpiresAt, monitor.config.certWarnDays ?? DEFAULT_CERT_WARN_DAYS);
    if (!severity) continue;
    expiring.push(monitor.id);
    const days = daysLeft(monitor.certExpiresAt!);
    await syncAlert("certificate", monitor.id, {
      title: days < 0 ? `Certificate of ${monitor.name} has expired` : `Certificate of ${monitor.name} expires soon`,
      description: `${monitor.target}: ${monitor.certExpiresAt!.toISOString().slice(0, 10)}${monitor.certIssuer ? `, ${monitor.certIssuer}` : ""}`,
      severity,
      serviceId: monitor.serviceId,
      labels: { monitor: monitor.name },
    });
  }
  await clearOwnAlertsExcept("certificate", expiring);
  await clearOwnAlertsExcept("monitor", rows.filter((monitor) => monitor.state === "down").map((monitor) => monitor.id));
}

export async function pruneMonitorHistory() {
  await db.execute(sql`delete from ${monitorChecks} where at < now() - interval '14 days'`);
  await db.execute(sql`delete from ${monitorHours} where hour < now() - interval '400 days'`);
}

/* -------------------------------------------------------------- reading */

export type UptimeDay = { day: string; total: number; failed: number };

const listed = {
  id: monitors.id,
  name: monitors.name,
  kind: monitors.kind,
  target: monitors.target,
  config: monitors.config,
  severity: monitors.severity,
  intervalSeconds: monitors.intervalSeconds,
  timeoutMs: monitors.timeoutMs,
  failuresToAlert: monitors.failuresToAlert,
  active: monitors.active,
  state: monitors.state,
  stateSince: monitors.stateSince,
  lastCheckAt: monitors.lastCheckAt,
  lastError: monitors.lastError,
  lastLatencyMs: monitors.lastLatencyMs,
  certExpiresAt: monitors.certExpiresAt,
  certIssuer: monitors.certIssuer,
  serviceId: monitors.serviceId,
  serviceName: services.name,
  serviceSlug: services.slug,
  assetId: monitors.assetId,
  assetName: assets.name,
};

export async function listMonitors(filter: { serviceId?: number; assetId?: number } = {}) {
  return db
    .select(listed)
    .from(monitors)
    .leftJoin(services, eq(services.id, monitors.serviceId))
    .leftJoin(assets, eq(assets.id, monitors.assetId))
    .where(and(filter.serviceId ? eq(monitors.serviceId, filter.serviceId) : undefined, filter.assetId ? eq(monitors.assetId, filter.assetId) : undefined))
    .orderBy(sql`case when not ${monitors.active} then 3 when ${monitors.state} = 'down' then 0 when ${monitors.state} = 'pending' then 1 else 2 end`, asc(monitors.name));
}
export type MonitorRow = Awaited<ReturnType<typeof listMonitors>>[number];

export async function getMonitor(id: number): Promise<MonitorRow | null> {
  const [row] = await db.select(listed).from(monitors).leftJoin(services, eq(services.id, monitors.serviceId)).leftJoin(assets, eq(assets.id, monitors.assetId)).where(eq(monitors.id, id)).limit(1);
  return row ?? null;
}

/** Results per local day, oldest first; days without any result are filled in with zeros. */
export async function uptimeByDay(days: number, timeZone: string, by: "monitor" | "service" = "monitor"): Promise<Map<number, UptimeDay[]>> {
  const key = by === "monitor" ? sql`h.monitor_id` : sql`m.service_id`;
  const result = await db.execute(sql`
    select ${key} as key, to_char(h.hour at time zone ${timeZone}, 'YYYY-MM-DD') as day, sum(h.total)::int as total, sum(h.failed)::int as failed
    from ${monitorHours} h join ${monitors} m on m.id = h.monitor_id
    where h.hour > now() - ${seconds((days + 1) * 86_400)} and ${key} is not null
    group by 1, 2`);
  const today = await db.execute<{ day: string }>(sql`select to_char(d, 'YYYY-MM-DD') as day from generate_series((now() at time zone ${timeZone})::date - ${days - 1}::int, (now() at time zone ${timeZone})::date, interval '1 day') d order by d`);
  const calendar = today.rows.map((row) => row.day);
  const grouped = Map.groupBy(result.rows as { key: number; day: string; total: number; failed: number }[], (row) => Number(row.key));
  return new Map(
    [...grouped].map(([id, rows]) => {
      const known = new Map(rows.map((row) => [row.day, row]));
      return [id, calendar.map((day) => ({ day, total: Number(known.get(day)?.total ?? 0), failed: Number(known.get(day)?.failed ?? 0) }))];
    }),
  );
}

export async function monitorHistory(id: number, hours: number) {
  const since = new Date(Date.now() - hours * 3_600_000);
  // At most 180 points whatever the interval: more would not fit on the chart.
  const step = Math.max(60, Math.round((hours * 3600) / 180));
  const [points, checks] = await Promise.all([
    db.execute(sql`
      select to_timestamp(floor(extract(epoch from at) / ${step}) * ${step}) as at, percentile_cont(0.5) within group (order by latency_ms)::int as median, max(latency_ms)::int as slowest, count(*) filter (where not ok)::int as failed, count(*)::int as total
      from ${monitorChecks} where monitor_id = ${id} and at >= ${since.toISOString()}::timestamptz group by 1 order by 1`),
    db.select().from(monitorChecks).where(and(eq(monitorChecks.monitorId, id), gte(monitorChecks.at, since))).orderBy(desc(monitorChecks.at)).limit(30),
  ]);
  return {
    points: (points.rows as { at: string | Date; median: number | null; slowest: number | null; failed: number; total: number }[]).map((row) => ({ ...row, at: new Date(row.at).toISOString() })),
    checks,
  };
}

export async function listCertificates() {
  return db
    .select({ id: monitors.id, name: monitors.name, target: monitors.target, certExpiresAt: monitors.certExpiresAt, certIssuer: monitors.certIssuer, config: monitors.config, serviceName: services.name })
    .from(monitors)
    .leftJoin(services, eq(services.id, monitors.serviceId))
    .where(and(eq(monitors.active, true), isNotNull(monitors.certExpiresAt)))
    .orderBy(asc(monitors.certExpiresAt));
}
