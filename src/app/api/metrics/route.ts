import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { secretsMatch } from "@/lib/security";

export const dynamic = "force-dynamic";

type Gauge = { name: string; help: string; value: number };

function render(metrics: Gauge[]) {
  return metrics.map(({ name, help, value }) => `# HELP ${name} ${help}\n# TYPE ${name} gauge\n${name} ${value}\n`).join("");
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
      (select count(*)::int from tasks where status <> 'done') as tasks_open,
      (select count(*)::int from tasks where status <> 'done' and due_at < now()) as tasks_overdue,
      (select count(*)::int from runbooks where status = 'published') as runbooks_published,
      (select count(*)::int from runbooks where status = 'published' and updated_at < now() - interval '180 days') as runbooks_stale,
      (select count(*)::int from runs where status = 'running') as runs_active,
      (select count(*)::int from users where active) as users_active,
      (select count(*)::int from reminders where notified_at is null and done_at is null and greatest(due_at, snoozed_until) < now() - interval '5 minutes') as reminders_late,
      (select coalesce(sum(size), 0)::float from files) as files_bytes
  `);
  const row = (result.rows as Record<string, unknown>[])[0] ?? {};
  const gauge = (name: string, help: string, value: unknown): Gauge => ({ name: `opscraft_${name}`, help, value: Number(value ?? 0) });

  const metrics: Gauge[] = [
    gauge("up", "1 when the app can reach its database", 1),
    gauge("tasks_open", "Unfinished tasks", row.tasks_open),
    gauge("tasks_overdue", "Unfinished tasks past their deadline", row.tasks_overdue),
    gauge("runbooks_published", "Published runbooks in the library", row.runbooks_published),
    gauge("runbooks_stale", "Published runbooks nobody has reviewed for 180 days", row.runbooks_stale),
    gauge("runs_active", "Runbook executions in progress", row.runs_active),
    gauge("reminders_late", "Reminders not delivered five minutes after their time: the scheduler is stuck", row.reminders_late),
    gauge("files_bytes", "Size of the uploaded files in the database", row.files_bytes),
    gauge("users_active", "Active workspace members", row.users_active),
    gauge("process_uptime_seconds", "Process uptime of this instance", Math.round(process.uptime())),
    gauge("process_memory_heap_bytes", "Node.js heap used", process.memoryUsage().heapUsed),
  ];

  return new Response(render(metrics), {
    headers: {
      "content-type": "text/plain; version=0.0.4; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
