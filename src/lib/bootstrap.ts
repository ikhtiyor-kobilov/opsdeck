import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { passwordIssues } from "@/lib/security";
import { ensureRbacSeeded } from "@/lib/rbac";
import { startScheduler } from "@/lib/scheduler";

let bootstrapPromise: Promise<{ seeded: boolean; reason?: string }> | null = null;

/**
 * First-run bootstrap.
 *
 * Only two things happen automatically on an empty database:
 *  1. the RBAC matrix (roles, permissions, grants) is made available, and
 *  2. one workspace administrator is created from OPSDECK_ADMIN_EMAIL /
 *     OPSDECK_ADMIN_PASSWORD so the console can be reached at all.
 *
 * No sample services, runbooks, incidents or extra users are ever created —
 * production starts empty and every record comes from your team.
 */
async function runBootstrap() {
  await ensureRbacSeeded();
  startScheduler();

  const existing = await db.execute(sql`select count(*)::int as count from users`);
  const count = Number((existing.rows as { count: number }[])[0]?.count ?? 0);
  if (count > 0) return { seeded: false, reason: "already-initialised" };

  const adminEmail = (process.env.OPSDECK_ADMIN_EMAIL ?? "admin@opsdeckbook.io").toLowerCase();
  const adminPassword = process.env.OPSDECK_ADMIN_PASSWORD ?? "opsdeckbook";

  const issues = passwordIssues(adminPassword, adminEmail);
  if (issues.length) {
    console.warn(
      `[bootstrap] OPSDECK_ADMIN_PASSWORD is weak (missing: ${issues.join(", ")}). ` +
        "Rotate it immediately after the first login — Profile → password.",
    );
  }

  await db
    .insert(users)
    .values({
      email: adminEmail,
      name: "Ops Admin",
      role: "admin",
      team: "Operations",
      accent: "cyan",
      locale: "uz",
      passwordHash: hashPassword(adminPassword),
    })
    .onConflictDoNothing();

  return { seeded: false, reason: "admin-created" };
}

export async function ensureBootstrap() {
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().catch((error) => {
      bootstrapPromise = null;
      console.error("[bootstrap] failed:", error instanceof Error ? error.message : error);
      return { seeded: false, reason: "error" };
    });
  }
  return bootstrapPromise;
}
