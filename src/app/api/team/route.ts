import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { apiError, json, readBody, withPermission } from "@/lib/api";
import { hashPassword, logActivity } from "@/lib/auth";
import { passwordIssues } from "@/lib/security";
import { listTeam } from "@/lib/queries";
import { defaultTimeZone } from "@/lib/time";
import { teamInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Everybody else gets names from /api/options; emails and sign-in details stay here. */
export const GET = withPermission("team:manage", async () => json({ team: await listTeam() }));

const ACCENTS = teamInputSchema.shape.accent.unwrap().options;

/** The colour fewest people have, so that a rota can be read at a glance. */
async function freeAccent() {
  const used = await db.select({ accent: users.accent, people: count() }).from(users).where(eq(users.active, true)).groupBy(users.accent);
  const people = (accent: string) => used.find((row) => row.accent === accent)?.people ?? 0;
  return [...ACCENTS].sort((a, b) => people(a) - people(b))[0]!;
}

export const POST = withPermission("team:manage", async ({ user, request }) => {
  const input = await readBody(request, teamInputSchema);
  // Otherwise the right to add people would be the right to become an administrator.
  if (input.role === "admin" && user.role !== "admin") return apiError("Only an administrator can manage administrators", 403);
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
      accent: input.accent ?? (await freeAccent()),
      timezone: defaultTimeZone(),
      passwordHash: hashPassword(input.password),
      mustChangePassword: true,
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
