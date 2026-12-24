import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { alertIntegrations } from "@/db/schema";
import { apiError, handleError, json, readText } from "@/lib/api";
import { normalizePayload } from "@/lib/ops/alert-payloads";
import { ingestAlerts } from "@/lib/ops/alerts";
import { hitRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Where monitoring systems deliver alerts.
 *
 *   curl -X POST https://ops.example.com/api/ingest \
 *     -H "authorization: Bearer oda_…" -H "content-type: application/json" \
 *     -d '{"title":"Disk 92% full on db-1","severity":"critical","key":"disk-db-1"}'
 *
 * The token identifies the integration, which decides how the body is read.
 * It is accepted in headers only: URLs end up in proxy and browser logs.
 */
export async function POST(request: Request) {
  try {
    const token =
      request.headers.get("authorization")?.replace(/^bearer\s+/i, "").trim() ?? request.headers.get("x-opscraft-token")?.trim();
    if (!token?.startsWith("oda_")) return apiError("Integration token required", 401);

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const [integration] = await db
      .select()
      .from(alertIntegrations)
      .where(and(eq(alertIntegrations.tokenHash, tokenHash), eq(alertIntegrations.active, true)))
      .limit(1);
    if (!integration) return apiError("Unknown or paused integration", 401);

    // Senders retry on 429, so a runaway one is slowed down, not cut off.
    if (await hitRateLimit(`ingest:${integration.id}`, 600, 60)) return apiError("Too many deliveries", 429);

    const raw = await readText(request);
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return apiError("Body must be JSON", 400);
    }

    const incoming = normalizePayload(integration.kind, payload);
    const result = await ingestAlerts(integration, incoming);
    await db
      .update(alertIntegrations)
      .set({ lastReceivedAt: new Date(), receivedCount: sql`${alertIntegrations.receivedCount} + ${incoming.length}` })
      .where(eq(alertIntegrations.id, integration.id));
    return json({ accepted: incoming.length, ...result }, 202);
  } catch (error) {
    return handleError(error);
  }
}
