import { desc } from "drizzle-orm";
import { db } from "@/db";
import { activityLog } from "@/db/schema";
import { apiError, withAuth } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { listRunbooks } from "@/lib/queries";
import { listTasks } from "@/lib/ops/queries";
import { EXPORT_SIZE } from "@/lib/paging";
import { hasPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

type Export = { columns: string[]; rows: () => Promise<Record<string, unknown>[]> };

/** `GET /api/export/tasks?q=…` takes the same filters as the matching page. */
export const GET = withAuth(async ({ user, request, params }) => {
  const query = Object.fromEntries(new URL(request.url).searchParams) as Record<string, string | undefined>;
  const exports: Record<string, Export> = {
    runbooks: {
      columns: ["slug", "title", "track", "category", "tags", "status", "version", "estimatedMinutes", "authorName", "runCount", "lastRunAt", "updatedAt"],
      rows: async () => (await listRunbooks({ q: query.q, track: query.track, status: query.status, tag: query.tag }, { size: EXPORT_SIZE })).rows,
    },
    tasks: {
      columns: ["ref", "title", "kind", "status", "priority", "assigneeName", "dueAt", "completedAt", "externalRef", "createdByName", "createdAt"],
      rows: async () => (await listTasks({ q: query.q, kind: query.kind, assignee: query.assignee }, { size: EXPORT_SIZE })).rows,
    },
    activity: {
      columns: ["createdAt", "actorName", "verb", "entity", "entityId", "summary"],
      rows: () => db.select().from(activityLog).orderBy(desc(activityLog.id)).limit(EXPORT_SIZE),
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
