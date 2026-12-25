import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { loadCatalogue } from "@/lib/ops/catalogue";
import { onCallNow } from "@/lib/ops/oncall-store";
import { listSlos } from "@/lib/ops/slos";
import { secretsMatch } from "@/lib/security";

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
          .map(([k, v]) => `${k}="${String(v).replace(/[\\"\n]/g, "")}"`)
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
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const authorised = secretsMatch(bearer, process.env.METRICS_TOKEN) || Boolean(await getCurrentUser());
  if (!authorised) {
    return new Response("Unauthorized\n", { status: 401, headers: { "content-type": "text/plain" } });
  }

  const result = await db.execute(sql`
    select
      count(*) filter (where status <> 'resolved')::int as open_total,
      count(*) filter (where severity = 'sev1' and status <> 'resolved')::int as sev1_total,
      count(*) filter (where severity = 'sev2' and status <> 'resolved')::int as sev2_total,
      count(*) filter (where detected_at > now() - interval '24 hours')::int as declared_24h,
      count(*) filter (where resolved_at > now() - interval '7 days')::int as resolved_7d,
      coalesce(avg(extract(epoch from (resolved_at - detected_at)))
        filter (where resolved_at > now() - interval '7 days'), 0)::float as mttr_7d,
      (select count(*)::int from runbooks where status = 'published') as runbooks_published,
      (select count(*)::int from services) as services_total,
      (select count(*)::int from runbooks where status = 'published' and updated_at < now() - interval '180 days') as runbooks_stale,
      (select count(*)::int from runs where status = 'running') as runs_active,
      (select count(*)::int from runs where status = 'completed' and completed_at > now() - interval '24 hours') as runs_completed,
      (select count(*)::int from runs where status = 'aborted' and completed_at > now() - interval '24 hours') as runs_aborted,
      (select count(*)::int from users where active) as users_active,
      (select count(*)::int from alerts where status = 'firing' and severity = 'critical') as alerts_firing_critical,
      (select count(*)::int from alerts where status = 'firing' and severity = 'warning') as alerts_firing_warning,
      (select count(*)::int from alerts where status = 'acknowledged') as alerts_acknowledged,
      (select coalesce(max(extract(epoch from now() - firing_since)), 0)::float from alerts where status = 'firing') as alert_oldest,
      (select count(*)::int from tasks where status <> 'done') as tasks_open,
      (select count(*)::int from changes where status = 'in_progress') as changes_active,
      (select count(*)::int from monitors where active and state = 'down') as monitors_down,
      (select count(*)::int from monitors where active and kind <> 'heartbeat' and next_check_at < now() - interval '5 minutes') as monitors_late,
      (select count(*)::int from monitors where active) as monitors_active,
      (select coalesce(extract(epoch from min(cert_expires_at) - now()), 0)::float from monitors where active) as cert_soonest,
      (select count(*)::int from backup_jobs where active and health in ('failed', 'overdue')) as backups_failing,
      (select count(*)::int from backup_jobs where active and health = 'untested') as backups_untested
    from incidents
  `);
  const [catalogue, slos, duty] = await Promise.all([loadCatalogue(), listSlos(), onCallNow()]);
  const row = (result.rows as Record<string, unknown>[])[0] ?? {};

  const metrics: Gauge[] = [
    { name: "opscraft_up", help: "1 when the app can reach its database", value: 1 },
    {
      name: "opscraft_incidents_open",
      help: "Currently unresolved incidents",
      value: Number(row.open_total ?? 0),
    },
    {
      name: "opscraft_incidents_open_by_severity",
      help: "Unresolved incidents split by severity",
      value: Number(row.sev1_total ?? 0),
      labels: { severity: "sev1" },
    },
    {
      name: "opscraft_incidents_open_by_severity",
      help: "Unresolved incidents split by severity",
      value: Number(row.sev2_total ?? 0),
      labels: { severity: "sev2" },
    },
    {
      name: "opscraft_incidents_declared_24h",
      help: "Incidents declared in the last 24 hours",
      value: Number(row.declared_24h ?? 0),
    },
    {
      name: "opscraft_incidents_resolved_7d",
      help: "Incidents resolved in the last 7 days",
      value: Number(row.resolved_7d ?? 0),
    },
    {
      name: "opscraft_mttr_seconds_7d",
      help: "Mean time to restore over the last 7 days",
      value: Math.round(Number(row.mttr_7d ?? 0)),
    },
    {
      name: "opscraft_runbooks_published",
      help: "Published runbooks in the library",
      value: Number(row.runbooks_published ?? 0),
    },
    {
      name: "opscraft_services_total",
      help: "Services in the catalogue",
      value: Number(row.services_total ?? 0),
    },
    {
      name: "opscraft_services_degraded",
      help: "Services whose worked-out state is not operational",
      value: catalogue.services.filter((entry) => entry.health.status !== "operational").length,
    },
    { name: "opscraft_runbooks_stale", help: "Published runbooks nobody has reviewed for 180 days", value: Number(row.runbooks_stale ?? 0) },
    { name: "opscraft_runs_active", help: "Runbook executions in progress", value: Number(row.runs_active ?? 0) },
    { name: "opscraft_runs_finished_24h", help: "Runbook executions finished in the last 24 hours", value: Number(row.runs_completed ?? 0), labels: { outcome: "completed" } },
    { name: "opscraft_runs_finished_24h", help: "Runbook executions finished in the last 24 hours", value: Number(row.runs_aborted ?? 0), labels: { outcome: "aborted" } },
    {
      name: "opscraft_users_active",
      help: "Active workspace members",
      value: Number(row.users_active ?? 0),
    },
    { name: "opscraft_alerts_firing", help: "Unacknowledged alerts by severity", value: Number(row.alerts_firing_critical ?? 0), labels: { severity: "critical" } },
    { name: "opscraft_alerts_firing", help: "Unacknowledged alerts by severity", value: Number(row.alerts_firing_warning ?? 0), labels: { severity: "warning" } },
    { name: "opscraft_alerts_acknowledged", help: "Alerts somebody is working on", value: Number(row.alerts_acknowledged ?? 0) },
    { name: "opscraft_alert_oldest_unacknowledged_seconds", help: "Age of the oldest unacknowledged alert", value: Number(row.alert_oldest ?? 0) },
    { name: "opscraft_tasks_open", help: "Unfinished tasks", value: Number(row.tasks_open ?? 0) },
    { name: "opscraft_changes_in_progress", help: "Changes being implemented now", value: Number(row.changes_active ?? 0) },
    { name: "opscraft_monitors_active", help: "Monitors being checked", value: Number(row.monitors_active ?? 0) },
    { name: "opscraft_monitors_late", help: "Monitors whose check is more than five minutes overdue: the scheduler is stuck or too busy", value: Number(row.monitors_late ?? 0) },
    { name: "opscraft_monitors_down", help: "Monitors failing now", value: Number(row.monitors_down ?? 0) },
    { name: "opscraft_certificate_soonest_expiry_seconds", help: "Time until the first monitored certificate expires", value: Math.round(Number(row.cert_soonest ?? 0)) },
    { name: "opscraft_backups_failing", help: "Backup jobs that failed or are overdue", value: Number(row.backups_failing ?? 0) },
    { name: "opscraft_backups_untested", help: "Backup jobs without a recent restore test", value: Number(row.backups_untested ?? 0) },
    { name: "opscraft_oncall_uncovered", help: "On-call schedules with nobody on duty", value: duty.filter((entry) => entry.current === null).length },
    ...slos.flatMap((slo) => (slo.status.budgetLeft === null ? [] : [{ name: "opscraft_slo_budget_left_ratio", help: "Share of the error budget left in the current window", value: slo.status.budgetLeft, labels: { service: slo.serviceSlug, slo: slo.name } }])),
    {
      name: "opscraft_process_uptime_seconds",
      help: "Process uptime of this instance",
      value: Math.round(process.uptime()),
    },
    {
      name: "opscraft_process_memory_heap_bytes",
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
