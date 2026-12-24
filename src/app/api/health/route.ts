import { sql } from "drizzle-orm";
import { db } from "@/db";
import { createLogger, serializeError } from "@/lib/logger";
import { APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

/** Readiness: 200 when the database answers, 503 otherwise. Public, so it says nothing more. */
export async function GET() {
  const startedAt = Date.now();
  try {
    await db.execute(sql`select 1`);
    return Response.json({
      ok: true,
      service: "opsdeckbook",
      version: APP_VERSION,
      database: "connected",
      latencyMs: Date.now() - startedAt,
      uptimeSeconds: Math.round(process.uptime()),
    });
  } catch (error) {
    createLogger("health").error("database check failed", { err: serializeError(error) });
    return Response.json({ ok: false, service: "opsdeckbook", version: APP_VERSION, database: "unreachable" }, { status: 503 });
  }
}
