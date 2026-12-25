import { apiError, handleError, readText } from "@/lib/api";
import { heartbeatOf, receiveHeartbeat } from "@/lib/ops/monitors";
import { hitRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Where a cron job says that it ran:
 *
 *   0 3 * * * /opt/nightly.sh && curl -fsS -m 10 --retry 3 https://ops.example.com/api/ping/odh_…
 *
 * `?status=fail` reports a failure at once instead of waiting for silence. The
 * secret in the address can do nothing but report for this one job.
 */
async function handle(request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    if (!/^odh_[0-9a-f]{40}$/.test(token)) return apiError("Unknown heartbeat", 404);
    const id = await heartbeatOf(token);
    if (id === null) return apiError("Unknown heartbeat", 404);
    if (await hitRateLimit(`ping:${id}`, 30, 60)) return apiError("Too many deliveries", 429);
    const failed = new URL(request.url).searchParams.get("status") === "fail";
    const note = request.method === "POST" ? (await readText(request, 10_000)).trim().slice(0, 200) : "";
    if (!(await receiveHeartbeat(token, !failed, note || (failed ? "The script reported a failure" : null)))) return apiError("Unknown heartbeat", 404);
    return new Response("OK\n", { headers: { "content-type": "text/plain" } });
  } catch (error) {
    return handleError(error);
  }
}

export { handle as GET, handle as POST };
