import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { alerts, incidentUpdates, type Alert } from "@/db/schema";
import { logActivity } from "@/lib/auth";

type Actor = { id: number | null; name: string };

/**
 * State changes on a live alert. Each one is a guarded UPDATE, so when two
 * engineers press the same button only the first wins and the second gets
 * null, which the caller reports as "already handled".
 */

export async function acknowledgeAlert(id: number, actor: Actor): Promise<Alert | null> {
  const [alert] = await db
    .update(alerts)
    .set({ status: "acknowledged", acknowledgedAt: new Date(), acknowledgedById: actor.id, acknowledgedByName: actor.name })
    .where(and(eq(alerts.id, id), eq(alerts.status, "firing")))
    .returning();
  if (!alert) return null;
  await logActivity({
    actorId: actor.id,
    actorName: actor.name,
    verb: "acknowledged",
    entity: "alert",
    entityId: alert.id,
    summary: `acknowledged alert “${alert.title}”`,
  });
  return alert;
}

/** Marks alerts resolved and, once an incident has no live alert left, says so on its timeline. */
export async function resolveAlerts(ids: number[], actor: Actor | null): Promise<Alert[]> {
  if (ids.length === 0) return [];
  const resolved = await db
    .update(alerts)
    .set({ status: "resolved", resolvedAt: new Date() })
    .where(and(inArray(alerts.id, ids), sql`${alerts.status} <> 'resolved'`))
    .returning();

  if (actor) {
    for (const alert of resolved) {
      await logActivity({
        actorId: actor.id,
        actorName: actor.name,
        verb: "resolved",
        entity: "alert",
        entityId: alert.id,
        summary: `resolved alert “${alert.title}”`,
      });
    }
  }

  const incidentIds = [...new Set(resolved.map((a) => a.incidentId).filter((id): id is number => id !== null))];
  for (const incidentId of incidentIds) {
    const live = await db.execute(sql`
      select 1 from alerts where incident_id = ${incidentId} and status <> 'resolved' limit 1
    `);
    if (live.rows.length > 0) continue;
    await db.insert(incidentUpdates).values({
      incidentId,
      authorId: actor?.id ?? null,
      authorName: actor?.name ?? "system",
      status: null,
      body: "All alerts linked to this incident have cleared.",
    });
  }
  return resolved;
}
