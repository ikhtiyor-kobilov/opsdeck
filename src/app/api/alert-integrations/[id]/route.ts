import { eq } from "drizzle-orm";
import { db } from "@/db";
import { alertIntegrations } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { integrationSchema } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

export const PATCH = withPermission("alert:configure", async ({ user, request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, editOf(integrationSchema));
  if (Object.keys(input).length === 0) return apiError("Nothing to update", 422);
  const [updated] = await db.update(alertIntegrations).set(input).where(eq(alertIntegrations.id, id)).returning();
  if (!updated) return apiError("Integration not found", 404);
  await audit(user, "updated", "integration", id, `updated alert source “${updated.name}”`);
  return json({ ok: true });
});

export const DELETE = withPermission("alert:configure", async ({ user, params }) => {
  const id = idParam(params);
  const [deleted] = await db.delete(alertIntegrations).where(eq(alertIntegrations.id, id)).returning();
  if (!deleted) return apiError("Integration not found", 404);
  await audit(user, "removed", "integration", id, `removed alert source “${deleted.name}”`);
  return json({ ok: true });
});
