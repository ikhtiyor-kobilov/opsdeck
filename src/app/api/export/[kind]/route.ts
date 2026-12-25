import { desc } from "drizzle-orm";
import { db } from "@/db";
import { activityLog } from "@/db/schema";
import { apiError, withAuth } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { listIncidents, listRunbooks } from "@/lib/queries";
import { listAssets } from "@/lib/ops/assets";
import { listDeployments } from "@/lib/ops/deployments";
import { listAlerts, listChanges, listTasks } from "@/lib/ops/queries";
import { hasPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const LIMIT = 10_000;
type Export = { columns: string[]; rows: () => Promise<Record<string, unknown>[]> };

/** `GET /api/export/alerts?q=…` takes the same filters as the matching page. */
export const GET = withAuth(async ({ user, request, params }) => {
  const query = Object.fromEntries(new URL(request.url).searchParams) as Record<string, string | undefined>;
  const exports: Record<string, Export> = {
    alerts: {
      columns: ["id", "severity", "status", "title", "source", "serviceName", "occurrences", "startsAt", "acknowledgedAt", "acknowledgedByName", "resolvedAt", "incidentRef", "changeRef"],
      rows: () => listAlerts({ state: query.state ?? "all", severity: query.severity, q: query.q, limit: LIMIT }),
    },
    runbooks: {
      columns: ["slug", "title", "track", "category", "tags", "status", "version", "estimatedMinutes", "serviceName", "authorName", "runCount", "lastRunAt", "updatedAt"],
      rows: () => listRunbooks({ q: query.q, track: query.track, service: query.service, status: query.status, tag: query.tag }),
    },
    tasks: {
      columns: ["ref", "title", "kind", "status", "priority", "assigneeName", "dueAt", "completedAt", "serviceName", "externalRef", "createdByName", "createdAt"],
      rows: () => listTasks({ q: query.q, kind: query.kind, assignee: query.assignee }),
    },
    changes: {
      columns: ["ref", "title", "kind", "risk", "status", "plannedStart", "plannedEnd", "serviceNames", "requesterName", "implementerName"],
      rows: () => listChanges({ view: query.view ?? "all", q: query.q }),
    },
    incidents: {
      columns: ["ref", "title", "severity", "status", "serviceName", "commanderName", "detectedAt", "resolvedAt", "impact"],
      rows: () => listIncidents({ q: query.q, status: query.status, severity: query.severity }),
    },
    assets: {
      columns: ["name", "kind", "status", "environment", "addresses", "os", "cpuCores", "memoryMb", "diskGb", "provider", "location", "serial", "ownerTeam", "serviceName", "supportEndsOn", "patchedAt", "pendingUpdates", "rebootRequired", "reportedAt", "issues", "tags"],
      rows: () => listAssets(query),
    },
    deployments: {
      columns: ["serviceName", "environment", "version", "status", "startedAt", "finishedAt", "committedAt", "commitSha", "actorName", "unplanned", "changeRef", "incidentRef", "url", "note"],
      rows: () => listDeployments({ environment: query.environment, service: query.service, limit: LIMIT }),
    },
    activity: {
      columns: ["createdAt", "actorName", "verb", "entity", "entityId", "summary"],
      rows: () => db.select().from(activityLog).orderBy(desc(activityLog.id)).limit(LIMIT),
    },
  };
  const kind = String(params.kind);
  const wanted = Object.hasOwn(exports, kind) ? exports[kind]! : null;
  if (!wanted) return apiError(`Unknown export. Available: ${Object.keys(exports).join(", ")}`, 404);
  if (kind === "activity" && !hasPermission(user.role, "team:manage")) return apiError("Insufficient permissions", 403);

  return new Response(toCsv(await wanted.rows(), wanted.columns), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="opscraft-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
});
