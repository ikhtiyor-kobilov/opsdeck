import { apiError, handleError, json } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { runOpsSweeps } from "@/lib/ops/sweeps";
import { hasPermission } from "@/lib/rbac";
import { sweepReminders } from "@/lib/scheduler";
import { secretsMatch } from "@/lib/security";

export const dynamic = "force-dynamic";

/**
 * External scheduler entry point, for hosts that put the process to sleep:
 *
 *   curl -X POST -H "authorization: Bearer $CRON_TOKEN" https://host/api/cron/reminders
 *
 * The container runs its own scheduler, so this is optional. Without
 * CRON_TOKEN only a signed-in administrator may trigger a sweep.
 */
export async function POST(request: Request) {
  try {
    const provided = request.headers.get("authorization")?.replace(/^bearer\s+/i, "");
    if (!secretsMatch(provided, process.env.CRON_TOKEN)) {
      const user = await getCurrentUser();
      if (!user || !hasPermission(user.role, "integrations:manage")) return apiError("Unauthorized", 401);
    }
    const [result] = await Promise.all([sweepReminders(), runOpsSweeps()]);
    return json({ ok: true, ...result, sweptAt: new Date().toISOString() });
  } catch (error) {
    return handleError(error);
  }
}
