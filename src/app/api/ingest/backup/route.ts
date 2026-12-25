import { apiError, handleError, json, readBody } from "@/lib/api";
import { backupJobOf, reportBackup } from "@/lib/ops/backups";
import { backupReportSchema } from "@/lib/ops/platform-validation";
import { hitRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * The last line of a backup script:
 *
 *   curl -fsS https://ops.example.com/api/ingest/backup -H "authorization: Bearer odb_…" \
 *     -H "content-type: application/json" -d '{"status":"success","sizeBytes":73400320,"durationSeconds":41}'
 */
export async function POST(request: Request) {
  try {
    const token = request.headers.get("authorization")?.replace(/^bearer\s+/i, "").trim();
    if (!token || !/^odb_[0-9a-f]{40}$/.test(token)) return apiError("Backup token required", 401);
    const id = await backupJobOf(token);
    if (id === null) return apiError("Unknown or paused backup job", 401);
    if (await hitRateLimit(`backup:${id}`, 30, 60)) return apiError("Too many deliveries", 429);
    const input = await readBody(request, backupReportSchema, 20_000);
    const result = await reportBackup(token, { ok: input.status === "success", sizeBytes: input.sizeBytes ?? null, durationSeconds: input.durationSeconds ?? null, message: input.message ?? null });
    return result ? json(result, 202) : apiError("Unknown or paused backup job", 401);
  } catch (error) {
    return handleError(error);
  }
}
