import { eq } from "drizzle-orm";
import { db } from "@/db";
import { alerts } from "@/db/schema";
import { apiError, idParam, json, readBody, withPermission } from "@/lib/api";
import { acknowledgeAlert, resolveAlerts } from "@/lib/ops/alert-state";
import { escalateNow, linkToIncident } from "@/lib/ops/alerts";
import { alertActionSchema } from "@/lib/ops/validation";
import { hasPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export const PATCH = withPermission("alert:manage", async ({ user, request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, alertActionSchema);
  const [alert] = await db.select().from(alerts).where(eq(alerts.id, id)).limit(1);
  if (!alert) return apiError("Alert not found", 404);

  if (input.action === "ack") {
    const updated = await acknowledgeAlert(id, user);
    return updated ? json({ alert: updated }) : apiError("Somebody has already handled this alert", 409);
  }
  if (input.action === "resolve") {
    const [updated] = await resolveAlerts([id], user);
    return updated ? json({ alert: updated }) : apiError("This alert is already resolved", 409);
  }
  if (input.action === "escalate") {
    if (alert.status !== "firing") return apiError("Only an unacknowledged alert can be escalated", 409);
    return (await escalateNow(alert, user)) ? json({ ok: true }) : apiError("Everyone in the escalation policy has already been paged", 409);
  }

  if (!hasPermission(user.role, "incident:command")) return apiError("Insufficient permissions", 403);
  if (alert.status === "firing") await acknowledgeAlert(id, user);
  const incidentId = await linkToIncident(alert, user, {
    severity: input.severity ?? (alert.severity === "critical" ? "sev2" : "sev3"),
    reuseOpen: false,
  });
  return json({ incidentId }, 201);
});
