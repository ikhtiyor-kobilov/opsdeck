import { eq } from "drizzle-orm";
import { db } from "@/db";
import { services } from "@/db/schema";
import { apiError, editOf, json, readBody, withAuth, withWriter } from "@/lib/api";
import { audit } from "@/lib/audit";
import { logActivity } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { serviceInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const PATCH = withAuth(async ({ user, request, params }) => {
  const { id } = await params;
  const serviceId = Number(id);
  if (!Number.isInteger(serviceId)) return apiError("Invalid service id", 400);

  const input = await readBody(request, editOf(serviceInputSchema));
  // Whoever runs an incident sets the health of a service; the rest of the
  // record belongs to people who maintain the catalogue.
  const statusOnly = Object.keys(input).every((key) => key === "status");
  if (!hasPermission(user.role, "content:write") && !(statusOnly && hasPermission(user.role, "incident:command"))) {
    return apiError("Insufficient permissions", 403);
  }
  const existing = await db.select().from(services).where(eq(services.id, serviceId)).limit(1);
  const current = existing[0];
  if (!current) return apiError("Service not found", 404);

  const [updated] = await db
    .update(services)
    .set({
      name: input.name ?? current.name,
      description: input.description === undefined ? current.description : input.description,
      tier: input.tier ?? current.tier,
      status: input.status ?? current.status,
      ownerTeam: input.ownerTeam === undefined ? current.ownerTeam : input.ownerTeam,
      channel: input.channel === undefined ? current.channel : input.channel,
      repoUrl: input.repoUrl === undefined ? current.repoUrl : input.repoUrl || null,
      dashboardUrl: input.dashboardUrl === undefined ? current.dashboardUrl : input.dashboardUrl || null,
      logsUrl: input.logsUrl === undefined ? current.logsUrl : input.logsUrl || null,
      updatedAt: new Date(),
    })
    .where(eq(services.id, serviceId))
    .returning();

  if (!input.status || input.status === current.status) {
    await audit(user, "updated", "service", serviceId, `updated service ${updated.name}`);
  } else {
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "updated",
      entity: "service",
      entityId: serviceId,
      summary: `set ${updated.name} health to ${input.status.replace("_", " ")}`,
      meta: { from: current.status, to: input.status },
    });
  }

  return json({ service: updated });
});

export const DELETE = withWriter(async ({ user, params }) => {
  const { id } = await params;
  const serviceId = Number(id);
  if (!Number.isInteger(serviceId)) return apiError("Invalid service id", 400);
  const [deleted] = await db.delete(services).where(eq(services.id, serviceId)).returning();
  if (!deleted) return apiError("Service not found", 404);
  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "deleted",
    entity: "service",
    entityId: serviceId,
    summary: `removed service ${deleted.name}`,
  });
  return json({ ok: true });
}, "content:delete");
