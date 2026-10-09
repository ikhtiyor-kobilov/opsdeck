import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { apiError, json, readBody, withWriter } from "@/lib/api";
import { hashPassword, logActivity } from "@/lib/auth";
import { passwordIssues } from "@/lib/security";
import { teamPatchSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const PATCH = withWriter(async ({ user, request, params }) => {
  if (user.role !== "admin") return apiError("Admin role required", 403);
  const { id } = await params;
  const userId = Number(id);
  if (!Number.isInteger(userId)) return apiError("Invalid user id", 400);

  const input = await readBody(request, teamPatchSchema.partial());
  const existing = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const current = existing[0];
  if (!current) return apiError("User not found", 404);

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
      name: input.name ?? current.name,
      role: input.role ?? current.role,
      team: input.team === undefined ? current.team : input.team,
      active: input.active ?? current.active,
      accent: input.accent ?? current.accent,
      passwordHash: input.password ? hashPassword(input.password) : current.passwordHash,
      ...(input.resetTotp
        ? { totpEnabled: false, totpSecret: null, totpBackupCodes: [] }
        : {}),
    })
    .where(eq(users.id, userId))
    .returning({ id: users.id, name: users.name, role: users.role, active: users.active });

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

export const DELETE = withWriter(async ({ user, params }) => {
  if (user.role !== "admin") return apiError("Admin role required", 403);
  const { id } = await params;
  const userId = Number(id);
  if (!Number.isInteger(userId)) return apiError("Invalid user id", 400);
  if (userId === user.id) return apiError("You cannot delete your own account", 400);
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
