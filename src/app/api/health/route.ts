import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureBootstrap } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  try {
    await db.execute(sql`select 1`);
    const bootstrap = await ensureBootstrap();
    return Response.json({
      ok: true,
      service: "opsdeckbook",
      version: "1.2.0",
      database: "connected",
      bootstrap,
      latencyMs: Date.now() - startedAt,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        service: "opsdeckbook",
        error: error instanceof Error ? error.message : "unknown error",
      },
      { status: 500 },
    );
  }
}
