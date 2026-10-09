import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Gauge = { name: string; help: string; value: number; labels?: Record<string, string> };

function render(metrics: Gauge[]) {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const metric of metrics) {
    if (!seen.has(metric.name)) {
      lines.push(`# HELP ${metric.name} ${metric.help}`);
      lines.push(`# TYPE ${metric.name} gauge`);
      seen.add(metric.name);
    }
    const labels = metric.labels
      ? `{${Object.entries(metric.labels)
          .map(([k, v]) => `${k}="${String(v).replace(/"/g, "")}"`)
          .join(",")}}`
      : "";
    lines.push(`${metric.name}${labels} ${metric.value}`);
  }
  return `${lines.join("\n")}\n`;
}

/**
 * Prometheus scrape endpoint.
 *
 * Access: a session cookie, or `Authorization: Bearer $METRICS_TOKEN`
 * (recommended for the Prometheus scraper).
 */
export async function GET(request: Request) {
  const token = process.env.METRICS_TOKEN;
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const authorised = Boolean(
    (token && bearer && bearer === token) || (await getCurrentUser()),
  );
  if (!authorised) {
    return new Response("Unauthorized\n", { status: 401, headers: { "content-type": "text/plain" } });
  }

  const result = await db.execute(sql`
    select
      count(*) filter (where status <> 'resolved')::int as open_total,
      count(*) filter (where severity = 'sev1' and status <> 'resolved')::int as sev1_total,
      count(*) filter (where severity = 'sev2' and status <> 'resolved')::int as sev2_total,
      count(*) filter (where status <> 'resolved' and detected_at > now() - interval '24 hours')::int as open_24h,
      count(*) filter (where resolved_at > now() - interval '7 days')::int as resolved_7d,
      coalesce(avg(extract(epoch from (resolved_at - detected_at)))
        filter (where resolved_at > now() - interval '7 days'), 0)::float as mttr_7d,
      (select count(*)::int from runbooks where status = 'published') as runbooks_published,
      (select count(*)::int from services where status <> 'operational') as services_degraded,
      (select count(*)::int from services) as services_total,
      (select count(*)::int from oncall_shifts where starts_at <= now() and ends_at >= now()) as oncall_active,
      (select count(*)::int from users where active) as users_active
    from incidents
  `);
  const row = (result.rows as Record<string, unknown>[])[0] ?? {};

  const metrics: Gauge[] = [
    { name: "opsdeck_up", help: "1 when the app can reach its database", value: 1 },
    {
      name: "opsdeck_incidents_open",
      help: "Currently unresolved incidents",
      value: Number(row.open_total ?? 0),
    },
    {
      name: "opsdeck_incidents_open_by_severity",
      help: "Unresolved incidents split by severity",
      value: Number(row.sev1_total ?? 0),
      labels: { severity: "sev1" },
    },
    {
      name: "opsdeck_incidents_open_by_severity",
      help: "Unresolved incidents split by severity",
      value: Number(row.sev2_total ?? 0),
      labels: { severity: "sev2" },
    },
    {
      name: "opsdeck_incidents_declared_24h",
      help: "Incidents declared in the last 24 hours",
      value: Number(row.open_24h ?? 0),
    },
    {
      name: "opsdeck_incidents_resolved_7d",
      help: "Incidents resolved in the last 7 days",
      value: Number(row.resolved_7d ?? 0),
    },
    {
      name: "opsdeck_mttr_seconds_7d",
      help: "Mean time to restore over the last 7 days",
      value: Math.round(Number(row.mttr_7d ?? 0)),
    },
    {
      name: "opsdeck_runbooks_published",
      help: "Published runbooks in the library",
      value: Number(row.runbooks_published ?? 0),
    },
    {
      name: "opsdeck_services_total",
      help: "Services in the catalogue",
      value: Number(row.services_total ?? 0),
    },
    {
      name: "opsdeck_services_degraded",
      help: "Services not in operational state",
      value: Number(row.services_degraded ?? 0),
    },
    {
      name: "opsdeck_oncall_active",
      help: "On-call shifts active right now",
      value: Number(row.oncall_active ?? 0),
    },
    {
      name: "opsdeck_users_active",
      help: "Active workspace members",
      value: Number(row.users_active ?? 0),
    },
    {
      name: "opsdeck_process_uptime_seconds",
      help: "Process uptime of this instance",
      value: Math.round(process.uptime()),
    },
    {
      name: "opsdeck_process_memory_heap_bytes",
      help: "Node.js heap used",
      value: process.memoryUsage().heapUsed,
    },
  ];

  return new Response(render(metrics), {
    headers: {
      "content-type": "text/plain; version=0.0.4; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
