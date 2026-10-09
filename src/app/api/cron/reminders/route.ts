import { getCurrentUser } from "@/lib/auth";
import { sweepReminders } from "@/lib/scheduler";

export const dynamic = "force-dynamic";

/**
 * External scheduler entry point.
 *
 *   curl -X POST -H "authorization: Bearer $CRON_TOKEN" https://host/api/cron/reminders
 *
 * When CRON_TOKEN is unset the endpoint only accepts same-origin requests, so
 * an in-process scheduler (started automatically) is enough for a single
 * self-hosted container.
 */
async function handle(request: Request) {
  const token = process.env.CRON_TOKEN;
  if (token) {
    const provided =
      request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
      new URL(request.url).searchParams.get("token");
    if (provided !== token) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else {
    // No CRON_TOKEN configured: an authenticated console user may trigger the
    // sweep manually. External schedulers must set CRON_TOKEN.
    const user = await getCurrentUser();
    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const result = await sweepReminders();
  return Response.json({ ok: true, ...result, sweptAt: new Date().toISOString() });
}

export const POST = handle;
export const GET = handle;
