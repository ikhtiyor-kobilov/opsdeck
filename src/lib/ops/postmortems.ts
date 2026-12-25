import { and, desc, eq, inArray, isNull, or, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { incidents, postmortems, services, tasks } from "@/db/schema";

export async function getPostmortem(incidentId: number) {
  return (await db.select().from(postmortems).where(eq(postmortems.incidentId, incidentId)).limit(1))[0] ?? null;
}

/** Every written postmortem, and the closed serious incidents that still owe one. */
export async function listPostmortems() {
  const rows = await db
    .select({ id: incidents.id, ref: incidents.ref, title: incidents.title, severity: incidents.severity, resolvedAt: incidents.resolvedAt, serviceName: services.name, status: postmortems.status, authorName: postmortems.authorName, publishedAt: postmortems.publishedAt })
    .from(incidents)
    .leftJoin(postmortems, eq(postmortems.incidentId, incidents.id))
    .leftJoin(services, eq(services.id, incidents.serviceId))
    .where(and(isNull(incidents.duplicateOfId), or(isNotNull(postmortems.id), and(eq(incidents.status, "resolved"), inArray(incidents.severity, ["sev1", "sev2"])))))
    .orderBy(desc(incidents.detectedAt))
    .limit(200);
  const work = rows.length === 0 ? [] : await db.select({ incidentId: tasks.incidentId, status: tasks.status }).from(tasks).where(inArray(tasks.incidentId, rows.map((row) => row.id)));
  return rows.map((row) => {
    const own = work.filter((task) => task.incidentId === row.id);
    return { ...row, actions: own.length, actionsOpen: own.filter((task) => task.status !== "done").length };
  });
}
