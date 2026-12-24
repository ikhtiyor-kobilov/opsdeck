import { eq } from "drizzle-orm";
import { db } from "@/db";
import { escalationPolicies } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { policySchema } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

export const PATCH = withPermission("alert:configure", async ({ user, request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, editOf(policySchema));
  if (Object.keys(input).length === 0) return apiError("Nothing to update", 422);
  const [updated] = await db.update(escalationPolicies).set(input).where(eq(escalationPolicies.id, id)).returning();
  if (!updated) return apiError("Policy not found", 404);
  await audit(user, "updated", "escalation", id, `updated escalation policy “${updated.name}”`);
  return json({ policy: updated });
});

export const DELETE = withPermission("alert:configure", async ({ user, params }) => {
  const id = idParam(params);
  const [deleted] = await db.delete(escalationPolicies).where(eq(escalationPolicies.id, id)).returning();
  if (!deleted) return apiError("Policy not found", 404);
  await audit(user, "removed", "escalation", id, `removed escalation policy “${deleted.name}”`);
  return json({ ok: true });
});
