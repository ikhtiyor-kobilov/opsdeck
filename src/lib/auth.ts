import { randomBytes, createHash, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { activityLog, sessions, users, type User } from "@/db/schema";

export const SESSION_COOKIE = "opsdeck_session";
const SESSION_TTL_DAYS = 14;

/**
 * Cookies are `Secure` in production. Set OPSDECK_INSECURE_COOKIES=true only for
 * plain-HTTP internal deployments (e.g. behind a TLS-terminating proxy that you
 * trust, or an air-gapped network) — browsers refuse Secure cookies over http.
 */
function cookieSecure() {
  if (process.env.OPSDECK_INSECURE_COOKIES === "true") return false;
  return process.env.NODE_ENV === "production";
}
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

/* ------------------------------------------------------------- passwords */

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  }).toString("hex");
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string) {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, salt, hash] = parts;
  const derived = scryptSync(password, salt, hash.length / 2, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  const expected = Buffer.from(hash, "hex");
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(derived, expected);
}

/* -------------------------------------------------------------- sessions */

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString("hex");
  const id = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const hdrs = await headers();
  await db.insert(sessions).values({
    id,
    userId,
    expiresAt,
    userAgent: hdrs.get("user-agent")?.slice(0, 250) ?? null,
    ip: (hdrs.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || null,
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    expires: expiresAt,
  });
  return { token, expiresAt };
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  }
  jar.delete(SESSION_COOKIE);
}

export type SessionUser = Pick<
  User,
  "id" | "email" | "name" | "role" | "team" | "accent" | "timezone" | "locale" | "telegramChatId"
>;

export async function getCurrentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      team: users.team,
      accent: users.accent,
      timezone: users.timezone,
      locale: users.locale,
      telegramChatId: users.telegramChatId,
      active: users.active,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row || !row.active) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    team: row.team,
    accent: row.accent,
    timezone: row.timezone,
    locale: row.locale,
    telegramChatId: row.telegramChatId,
  };
}

export class AuthError extends Error {}

export async function requireRole(roles: Array<User["role"]>) {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Authentication required");
  if (!roles.includes(user.role)) throw new AuthError("Insufficient permissions");
  return user;
}

export function canWrite(user: SessionUser | null) {
  return user?.role === "admin" || user?.role === "editor";
}

/* --------------------------------------------------------------- auditing */

export async function logActivity(input: {
  actorId?: number | null;
  actorName?: string | null;
  verb: string;
  entity: string;
  entityId?: number | null;
  summary: string;
  meta?: Record<string, unknown>;
}) {
  await db.insert(activityLog).values({
    actorId: input.actorId ?? null,
    actorName: input.actorName ?? null,
    verb: input.verb,
    entity: input.entity,
    entityId: input.entityId ?? null,
    summary: input.summary,
    meta: input.meta ?? null,
  });
}
