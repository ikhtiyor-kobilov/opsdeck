import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { apiError, json, readBody, withAuth, withWriter } from "@/lib/api";
import { hashPassword, logActivity } from "@/lib/auth";
import { passwordIssues } from "@/lib/security";
import { listTeam } from "@/lib/queries";
import { teamInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async () => {
  const team = await listTeam();
  return json({ team });
});

export const POST = withWriter(async ({ user, request }) => {
  if (user.role !== "admin") return apiError("Admin role required", 403);
  const input = await readBody(request, teamInputSchema);
  const email = input.email.toLowerCase();
  const issues = passwordIssues(input.password, email);
  if (issues.length) return apiError(`Password must have ${issues.join(", ")}`, 422);
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing.length) return apiError("That email is already registered", 409);

  const [created] = await db
    .insert(users)
    .values({
      email,
      name: input.name,
      role: input.role,
      team: input.team ?? null,
      accent: input.accent,
      passwordHash: hashPassword(input.password),
    })
    .returning({ id: users.id, email: users.email, name: users.name, role: users.role });

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "invited",
    entity: "user",
    entityId: created.id,
    summary: `added ${created.name} as ${created.role}`,
  });

  return json({ user: created }, 201);
});
