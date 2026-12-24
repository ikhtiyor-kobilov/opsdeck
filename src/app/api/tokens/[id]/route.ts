import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens } from "@/db/schema";
import { apiError, idParam, json, withAuth } from "@/lib/api";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const DELETE = withAuth(async ({ user, params }) => {
  const id = idParam(params);
  const [revoked] = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, user.id), isNull(apiTokens.revokedAt)))
    .returning({ name: apiTokens.name });
  if (!revoked) return apiError("Token not found", 404);
  await audit(user, "revoked", "token", id, `revoked API token “${revoked.name}”`);
  return json({ ok: true });
});
