import { and, eq, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens, sessions, users } from "@/db/schema";
import { apiError, json, readBody, withAuth } from "@/lib/api";
import { currentSessionId, hashPassword, logActivity, verifyPassword } from "@/lib/auth";
import { passwordIssues } from "@/lib/security";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const PATCH = withAuth(async ({ user, request }) => {
  const input = await readBody(
    request,
    z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(10, "At least 10 characters").max(200),
    }),
  );

  const rows = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
  const account = rows[0];
  if (!account) return apiError("Account not found", 404);

  if (!verifyPassword(input.currentPassword, account.passwordHash)) {
    return apiError("Current password is incorrect", 400);
  }

  if (input.newPassword === input.currentPassword) return apiError("The new password has to differ from the current one", 422);
  const issues = passwordIssues(input.newPassword, account.email);
  if (issues.length > 0) {
    return apiError(`Password needs ${issues.join(", ")}`, 422);
  }

  // Whoever got in with the old password may have left a token behind, so tokens end with the sessions.
  const current = await currentSessionId();
  const passwordHash = hashPassword(input.newPassword);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, mustChangePassword: false }).where(eq(users.id, user.id));
    await tx.delete(sessions).where(and(eq(sessions.userId, user.id), current ? ne(sessions.id, current) : undefined));
    await tx.update(apiTokens).set({ revokedAt: new Date() }).where(and(eq(apiTokens.userId, user.id), isNull(apiTokens.revokedAt)));
  });

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "updated",
    entity: "user",
    entityId: user.id,
    summary: "changed their own password",
  });

  return json({ ok: true });
});
