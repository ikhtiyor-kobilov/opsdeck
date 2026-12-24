import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens, sessions, users } from "@/db/schema";
import { apiError, editOf, json, readBody, withPermission } from "@/lib/api";
import { hashPassword, logActivity } from "@/lib/auth";
import { passwordIssues } from "@/lib/security";
import { teamPatchSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const PATCH = withPermission("team:manage", async ({ user, request, params }) => {
  const { id } = await params;
  const userId = Number(id);
  if (!Number.isInteger(userId)) return apiError("Invalid user id", 400);

  const input = await readBody(request, editOf(teamPatchSchema));
  if (Object.entries(input).every(([key, value]) => key === "resetTotp" && !value)) return apiError("Nothing to update", 422);
  const existing = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const current = existing[0];
  if (!current) return apiError("User not found", 404);

  if ((current.role === "admin" || input.role === "admin") && user.role !== "admin") {
    return apiError("Only an administrator can manage administrators", 403);
  }
  if (current.id === user.id && (input.role || input.active === false)) {
    return apiError("You cannot change your own role or deactivate yourself", 400);
  }

  if (input.password) {
    const issues = passwordIssues(input.password, current.email);
    if (issues.length) return apiError(`Password must have ${issues.join(", ")}`, 422);
  }

  const [updated] = await db
    .update(users)
    .set({
      // Only what was sent: writing the rest back would undo what somebody else has just saved.
      name: input.name,
      role: input.role,
      team: input.team,
      active: input.active,
      accent: input.accent,
      ...(input.password ? { passwordHash: hashPassword(input.password), mustChangePassword: current.id !== user.id } : {}),
      ...(input.resetTotp
        ? { totpEnabled: false, totpSecret: null, totpBackupCodes: [] }
        : {}),
    })
    .where(eq(users.id, userId))
    .returning({ id: users.id, name: users.name, role: users.role, active: users.active });

  // A reset exists because the old credentials are no longer trusted, so
  // whatever was signed in with them has to go too.
  if (input.password || input.resetTotp || input.active === false) {
    await db.delete(sessions).where(eq(sessions.userId, userId));
    await db.update(apiTokens).set({ revokedAt: new Date() }).where(and(eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)));
  }

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "updated",
    entity: "user",
    entityId: userId,
    summary: input.resetTotp
      ? `reset two-factor authentication for ${updated.name}`
      : `updated access for ${updated.name}`,
  });

  return json({ user: updated });
});

export const DELETE = withPermission("team:manage", async ({ user, params }) => {
  const { id } = await params;
  const userId = Number(id);
  if (!Number.isInteger(userId)) return apiError("Invalid user id", 400);
  if (userId === user.id) return apiError("You cannot delete your own account", 400);
  const [target] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  if (target?.role === "admin" && user.role !== "admin") return apiError("Only an administrator can manage administrators", 403);
  const [deleted] = await db.delete(users).where(eq(users.id, userId)).returning({ name: users.name });
  if (!deleted) return apiError("User not found", 404);
  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "removed",
    entity: "user",
    entityId: userId,
    summary: `removed ${deleted.name} from the workspace`,
  });
  return json({ ok: true });
});
