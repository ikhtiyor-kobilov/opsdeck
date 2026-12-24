import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { incidentUpdates, incidents, runbooks, services, users } from "@/db/schema";
import { apiError, editOf, json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { announceStatusChange } from "@/lib/incidents";
import { getIncident } from "@/lib/queries";
import { hasPermission } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import { INCIDENT_CORE_FIELDS, incidentPatchSchema } from "@/lib/validation";
import type { Incident } from "@/db/schema";

const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);

type CoreFieldPatch = Partial<Pick<Incident, (typeof INCIDENT_CORE_FIELDS)[number]>>;

async function describeCoreFieldChanges(
  input: CoreFieldPatch,
  current: Incident,
): Promise<string[]> {
  const touched = INCIDENT_CORE_FIELDS.filter((field) => input[field] !== undefined);
  if (touched.length === 0) return [];

  const serviceIds = new Set<number>();
  const userIds = new Set<number>();
  const runbookIds = new Set<number>();
  for (const field of touched) {
    const before = current[field];
    const after = input[field];
    if (same(before, after)) continue;
    if (field === "serviceId") {
      if (before) serviceIds.add(before as number);
      if (after) serviceIds.add(after as number);
    } else if (field === "commanderId") {
      if (before) userIds.add(before as number);
      if (after) userIds.add(after as number);
    } else if (field === "runbookId") {
      if (before) runbookIds.add(before as number);
      if (after) runbookIds.add(after as number);
    }
  }

  const [serviceRows, userRows, runbookRows] = await Promise.all([
    serviceIds.size ? db.select().from(services).where(inArray(services.id, [...serviceIds])) : [],
    userIds.size ? db.select().from(users).where(inArray(users.id, [...userIds])) : [],
    runbookIds.size ? db.select().from(runbooks).where(inArray(runbooks.id, [...runbookIds])) : [],
  ]);
  const serviceName = (id: number | null) => serviceRows.find((s) => s.id === id)?.name ?? "none";
  const userName = (id: number | null) => userRows.find((u) => u.id === id)?.name ?? "none";
  const runbookTitle = (id: number | null) => runbookRows.find((r) => r.id === id)?.title ?? "none";

  const changes: string[] = [];
  for (const field of touched) {
    const before = current[field];
    const after = input[field];
    if (same(before, after)) continue;
    switch (field) {
      case "title":
        changes.push(`title: "${before}" → "${after}"`);
        break;
      case "severity":
        changes.push(`severity: ${before} → ${after}`);
        break;
      case "serviceId":
        changes.push(`service: ${serviceName(before as number | null)} → ${serviceName(after as number | null)}`);
        break;
      case "commanderId":
        changes.push(`commander: ${userName(before as number | null)} → ${userName(after as number | null)}`);
        break;
      case "runbookId":
        changes.push(`runbook: ${runbookTitle(before as number | null)} → ${runbookTitle(after as number | null)}`);
        break;
      case "detectedAt":
        changes.push(`detected at: ${formatDateTime(before as Date)} → ${formatDateTime(after as string)}`);
        break;
    }
  }
  return changes;
}

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ params }) => {
  const { id } = await params;
  const data = await getIncident(Number(id));
  if (!data) return apiError("Incident not found", 404);
  return json(data);
});

export const PATCH = withWriter(async ({ user, request, params }) => {
  const { id } = await params;
  const incidentId = Number(id);
  if (!Number.isInteger(incidentId)) return apiError("Invalid incident id", 400);

  const existing = await db.select().from(incidents).where(eq(incidents.id, incidentId)).limit(1);
  const current = existing[0];
  if (!current) return apiError("Incident not found", 404);

  const input = await readBody(request, editOf(incidentPatchSchema));

  if (input.duplicateOfId !== undefined && input.duplicateOfId === incidentId) {
    return apiError("An incident cannot be marked as a duplicate of itself", 400);
  }

  const touchesCoreFields = INCIDENT_CORE_FIELDS.some((field) => input[field] !== undefined);
  if (touchesCoreFields) {
    const canEditCore = hasPermission(user.role, "incident:edit-core") || user.id === current.commanderId;
    if (!canEditCore) {
      return apiError("Only the incident commander or an admin can edit core fields", 403);
    }
  }

  const coreChanges = await describeCoreFieldChanges(
    {
      title: input.title,
      severity: input.severity,
      serviceId: input.serviceId,
      commanderId: input.commanderId,
      runbookId: input.runbookId,
      detectedAt: input.detectedAt ? new Date(input.detectedAt) : undefined,
    },
    current,
  );
  const statusChanged = input.status && input.status !== current.status;

  const [updated] = await db
    .update(incidents)
    .set({
      title: input.title ?? current.title,
      summary: input.summary === undefined ? current.summary : input.summary,
      severity: input.severity ?? current.severity,
      status: input.status ?? current.status,
      impact: input.impact === undefined ? current.impact : input.impact,
      rootCause: input.rootCause === undefined ? current.rootCause : input.rootCause,
      resolution: input.resolution === undefined ? current.resolution : input.resolution,
      commanderId: input.commanderId === undefined ? current.commanderId : input.commanderId,
      serviceId: input.serviceId === undefined ? current.serviceId : input.serviceId,
      runbookId: input.runbookId === undefined ? current.runbookId : input.runbookId,
      duplicateOfId: input.duplicateOfId === undefined ? current.duplicateOfId : input.duplicateOfId,
      detectedAt: input.detectedAt ? new Date(input.detectedAt) : current.detectedAt,
      resolvedAt: statusChanged
        ? input.status === "resolved"
          ? new Date(input.resolvedAt ?? Date.now())
          : null
        : current.resolvedAt,
      updatedAt: new Date(),
    })
    .where(eq(incidents.id, incidentId))
    .returning();

  if (coreChanges.length > 0) {
    await db.insert(incidentUpdates).values({
      incidentId,
      authorId: user.id,
      authorName: user.name,
      status: null,
      body: `Edited: ${coreChanges.join("; ")}.`,
    });
  }

  if (input.duplicateOfId !== undefined && input.duplicateOfId !== current.duplicateOfId) {
    const body = input.duplicateOfId
      ? await (async () => {
          const [target] = await db
            .select({ ref: incidents.ref })
            .from(incidents)
            .where(eq(incidents.id, input.duplicateOfId!))
            .limit(1);
          return `Marked as a duplicate of ${target?.ref ?? `#${input.duplicateOfId}`}.`;
        })()
      : "Unmarked as a duplicate.";
    await db.insert(incidentUpdates).values({
      incidentId,
      authorId: user.id,
      authorName: user.name,
      status: null,
      body,
    });
  }

  if (statusChanged) {
    await db.insert(incidentUpdates).values({
      incidentId,
      authorId: user.id,
      authorName: user.name,
      status: updated.status,
      body: `Status changed from ${current.status} to ${updated.status}.`,
    });
    await announceStatusChange(updated, current.status, user);
  } else {
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "updated",
      entity: "incident",
      entityId: incidentId,
      summary: `updated details of ${updated.ref}`,
    });
  }

  return json({ incident: updated });
}, "incident:command");
