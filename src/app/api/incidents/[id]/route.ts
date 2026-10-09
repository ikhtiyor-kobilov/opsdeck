import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { incidentUpdates, incidents, runbooks, services, users } from "@/db/schema";
import { apiError, json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { getIncident } from "@/lib/queries";
import { getI18n } from "@/lib/i18n";
import { durationBetween, formatDateTime } from "@/lib/utils";
import { notifyRoles } from "@/lib/notifications";
import { getSettings } from "@/lib/settings";
import { hasPermission } from "@/lib/rbac";
import {
  incidentResolvedMessage,
  sendTelegramMessage,
  sendTelegramToDefaultChat,
  telegramAudience,
} from "@/lib/telegram";
import { dispatchWebhooks } from "@/lib/webhooks";
import { INCIDENT_CORE_FIELDS, incidentPatchSchema } from "@/lib/validation";
import type { Incident } from "@/db/schema";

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
    if (before === after) continue;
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
    if (before === after) continue;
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

type Params = { params: Promise<{ id: string }> };

export const GET = withAuth(async ({ params }) => {
  const { id } = await params;
  const data = await getIncident(Number(id));
  if (!data) return apiError("Incident not found", 404);
  return json(data);
});

export const PATCH = withWriter(async ({ user, request, params }) => {
  const { t } = await getI18n();
  const { id } = await params;
  const incidentId = Number(id);
  if (!Number.isInteger(incidentId)) return apiError("Invalid incident id", 400);

  const existing = await db.select().from(incidents).where(eq(incidents.id, incidentId)).limit(1);
  const current = existing[0];
  if (!current) return apiError("Incident not found", 404);

  const input = await readBody(request, incidentPatchSchema.partial());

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
      resolvedAt:
        input.status === "resolved"
          ? input.resolvedAt
            ? new Date(input.resolvedAt)
            : new Date()
          : input.status
            ? null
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
      body: `Edited — ${coreChanges.join("; ")}.`,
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

    await notifyRoles(["admin", "editor", "viewer"], {
      kind: "incident",
      title: `${updated.ref} — ${t(`status.${updated.status}`)}`,
      body: updated.title,
      href: `/incidents/${updated.id}`,
      icon: "incident",
    });

    if (updated.status === "resolved") {
      const appSettings = await getSettings();
      if (appSettings.telegram.botToken && appSettings.telegram.alertOnResolve) {
        const baseUrl = process.env.APP_URL ?? "http://localhost:3000";
        const message = incidentResolvedMessage({
          ref: updated.ref,
          title: updated.title,
          duration: durationBetween(updated.detectedAt, updated.resolvedAt),
          url: `${baseUrl}/incidents/${updated.id}`,
        });
        await sendTelegramToDefaultChat(message).catch(() => undefined);
        const audience = await telegramAudience("incident").catch(() => []);
        await Promise.all(
          audience.map((member) =>
            sendTelegramMessage(member.chatId as string, message).catch(() => undefined),
          ),
        );
      }
    }
  }

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: updated.status === "resolved" ? "resolved" : "updated",
    entity: "incident",
    entityId: incidentId,
    summary:
      statusChanged
        ? `moved ${updated.ref} to ${updated.status}`
        : `updated details of ${updated.ref}`,
    meta: { from: current.status, to: updated.status, severity: updated.severity },
  });

  return json({ incident: updated });
}, "incident:command");
