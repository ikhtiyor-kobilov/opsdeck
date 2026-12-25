import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { monitors, services, sloBuckets, slos } from "@/db/schema";
import { clearOwnAlertsExcept, syncAlert } from "@/lib/ops/alerts";
import { formatPercent } from "@/lib/ops/monitor-rules";
import { BURN_WINDOWS, burnDown, sloStatus, type Count } from "@/lib/ops/slo";

export async function listSlos(filter: { serviceId?: number; id?: number } = {}) {
  const rows = await db
    .select({ slo: slos, serviceName: services.name, serviceSlug: services.slug, monitorName: monitors.name })
    .from(slos)
    .innerJoin(services, eq(services.id, slos.serviceId))
    .leftJoin(monitors, eq(monitors.id, slos.monitorId))
    .where(filter.id ? eq(slos.id, filter.id) : filter.serviceId ? eq(slos.serviceId, filter.serviceId) : undefined)
    .orderBy(asc(services.name), asc(slos.name));
  if (rows.length === 0) return [];
  // All windows of all objectives in one pass over the primary key. Summed as float8, which
  // is exact far beyond any request count and twice as fast as the numeric sum of a bigint.
  const windows = BURN_WINDOWS.map((minutes) => sql`, coalesce(sum(b.good::float8) filter (where b.at > now() - make_interval(mins => ${minutes})), 0)::float as ${sql.raw(`good_${minutes}`)}, coalesce(sum(b.total::float8) filter (where b.at > now() - make_interval(mins => ${minutes})), 0)::float as ${sql.raw(`total_${minutes}`)}`);
  const result = await db.execute(sql`
    select s.id, coalesce(sum(b.good::float8), 0)::float as good, coalesce(sum(b.total::float8), 0)::float as total,
      extract(epoch from now() - min(b.at))::float / 86400 as observed ${sql.join(windows, sql``)}
    from ${slos} s left join ${sloBuckets} b on b.slo_id = s.id and b.at > now() - make_interval(days => s.window_days)
    where s.id in (${sql.join(rows.map((row) => sql`${row.slo.id}`), sql`, `)}) group by s.id`);
  const counts = new Map((result.rows as Record<string, unknown>[]).map((row) => [Number(row.id), row]));
  return rows.map(({ slo, ...rest }) => {
    const row = counts.get(slo.id) ?? {};
    const of = (suffix: string): Count => ({ good: Number(row[`good${suffix}`] ?? 0), total: Number(row[`total${suffix}`] ?? 0) });
    const observedDays = Number(row.observed ?? 0);
    return { ...slo, ...rest, counts: of(""), observedDays, status: sloStatus(slo, of(""), new Map(BURN_WINDOWS.map((minutes) => [minutes, of(`_${minutes}`)])), observedDays) };
  });
}
export type SloRow = Awaited<ReturnType<typeof listSlos>>[number];

/** Budget left at the end of each day of the window. */
export async function sloBurnDown(slo: Pick<SloRow, "id" | "target" | "windowDays" | "observedDays">, timeZone: string) {
  const result = await db.execute<{ day: string; good: number; total: number }>(sql`
    select to_char(d.day, 'YYYY-MM-DD') as day, coalesce(sum(b.good::float8), 0)::float as good, coalesce(sum(b.total::float8), 0)::float as total
    from generate_series((now() at time zone ${timeZone})::date - ${slo.windowDays - 1}::int, (now() at time zone ${timeZone})::date, interval '1 day') d(day)
    left join ${sloBuckets} b on b.slo_id = ${slo.id} and b.at >= (d.day at time zone ${timeZone}) and b.at < ((d.day + interval '1 day') at time zone ${timeZone})
    group by d.day order by d.day`);
  const left = burnDown(result.rows, slo.target, slo.windowDays, slo.observedDays);
  return result.rows.map((row, index) => ({ day: row.day, left: left[index]!, bad: row.total - row.good, total: row.total }));
}

/** Good and total events from outside, for services whose real traffic is measured elsewhere. */
export async function addEvents(sloId: number, at: Date, { good, total }: Count) {
  await db
    .insert(sloBuckets)
    .values({ sloId, at: sql`date_trunc('minute', ${at.toISOString()}::timestamptz)`, good, total })
    .onConflictDoUpdate({ target: [sloBuckets.sloId, sloBuckets.at], set: { good: sql`${sloBuckets.good} + excluded.good`, total: sql`${sloBuckets.total} + excluded.total` } });
}

/** A new objective on an old monitor starts with the results that are still there. */
export async function backfill(slo: { id: number; monitorId: number | null; latencyMs: number | null }) {
  if (slo.monitorId === null) return;
  await db.execute(sql`
    insert into slo_buckets (slo_id, at, good, total)
    select ${slo.id}, date_trunc('minute', at), count(*) filter (where ok and (${slo.latencyMs}::int is null or latency_ms <= ${slo.latencyMs}::int)), count(*)
    from monitor_checks where monitor_id = ${slo.monitorId} and at < date_trunc('minute', now()) group by 2
    on conflict (slo_id, at) do update set good = excluded.good, total = excluded.total`);
}

export async function sweepSloAlerts() {
  const firing: number[] = [];
  for (const slo of await listSlos()) {
    const rule = slo.alerting ? slo.status.firing : null;
    if (!rule) continue;
    firing.push(slo.id);
    await syncAlert("slo", slo.id, {
      title: `Error budget of ${slo.serviceName}, ${slo.name} is burning`,
      description: `${formatPercent(slo.status.sli, 3)} / ${slo.target}%. ${Math.round(rule.budgetShare * 100)}% of the budget in ${rule.longMinutes / 60} h.`,
      severity: rule.severity,
      serviceId: slo.serviceId,
      labels: { slo: slo.name },
    });
  }
  await clearOwnAlertsExcept("slo", firing);
}

/** Minutes older than the longest alert window become hours: a 90-day window then reads 8 000 rows instead of 130 000. */
export async function foldSloBuckets() {
  await db.execute(sql`
    with moved as (
      delete from slo_buckets where at < date_trunc('hour', now() - interval '4 days') and at <> date_trunc('hour', at) returning slo_id, at, good, total
    )
    insert into slo_buckets (slo_id, at, good, total)
    select slo_id, date_trunc('hour', at), sum(good), sum(total) from moved group by 1, 2
    on conflict (slo_id, at) do update set good = slo_buckets.good + excluded.good, total = slo_buckets.total + excluded.total`);
  await db.execute(sql`delete from slo_buckets where at < now() - interval '100 days'`);
}
