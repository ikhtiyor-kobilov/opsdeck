import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { createLogger, serializeError } from "@/lib/logger";
import { passwordIssues } from "@/lib/security";
import { ensureRbacSeeded } from "@/lib/rbac";
import { startScheduler } from "@/lib/scheduler";
import { defaultTimeZone } from "@/lib/time";

const log = createLogger("bootstrap");

let bootstrapPromise: Promise<{ seeded: boolean; reason?: string }> | null = null;

/**
 * First-run bootstrap.
 *
 * Only two things happen automatically on an empty database:
 *  1. the RBAC matrix (roles, permissions, grants) is made available, and
 *  2. one workspace administrator is created from OPSCRAFT_ADMIN_EMAIL /
 *     OPSCRAFT_ADMIN_PASSWORD so the console can be reached at all.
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

  const adminEmail = (process.env.OPSCRAFT_ADMIN_EMAIL ?? "admin@opscraft.local").toLowerCase();
  const configured = process.env.OPSCRAFT_ADMIN_PASSWORD;
  // A well-known default would be an open door, so without one a random
  // password is made up and printed here, once.
  const adminPassword = configured || `${randomBytes(9).toString("base64url")}aA1`;
  const issues = passwordIssues(adminPassword, adminEmail);

  const created = await db
    .insert(users)
    .values({
      email: adminEmail,
      name: "Ops Admin",
      role: "admin",
      team: "Operations",
      accent: "cyan",
      locale: "uz",
      timezone: defaultTimeZone(),
      passwordHash: hashPassword(adminPassword),
      mustChangePassword: !configured || issues.length > 0,
    })
    .onConflictDoNothing()
    .returning({ id: users.id });

  // Another container may have won the race; its password is the one that counts.
  if (created.length > 0) {
    if (!configured) log.warn(`OPSCRAFT_ADMIN_PASSWORD is not set. First sign-in: ${adminEmail} / ${adminPassword}`);
    else if (issues.length) log.warn("OPSCRAFT_ADMIN_PASSWORD is weak and has to be changed at the first sign-in", { missing: issues });
  }

  return { seeded: false, reason: "admin-created" };
}

export async function ensureBootstrap() {
  // `next build` renders pages too, possibly with the real database in reach.
  if (process.env.NEXT_PHASE === "phase-production-build") return { seeded: false, reason: "build" };
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().catch((error) => {
      bootstrapPromise = null;
      log.error("bootstrap failed", { err: serializeError(error) });
      return { seeded: false, reason: "error" };
    });
  }
  return bootstrapPromise;
}
