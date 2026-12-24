import { randomBytes, createHash, scryptSync, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { activityLog, apiTokens, loginChallenges, sessions, users, type User } from "@/db/schema";
import { readPreferences, type Preferences } from "@/lib/preferences";
import { getMatrix } from "@/lib/rbac";
import { clientIpFrom } from "@/lib/request-ip";
import type { SectionKey } from "@/lib/sections";
import { sectionsFor } from "@/lib/settings";

export const SESSION_COOKIE = "opscraft_session";
const SESSION_TTL_DAYS = 14;

/**
 * Cookies are `Secure` in production. Set OPSCRAFT_INSECURE_COOKIES=true only for
 * plain-HTTP internal deployments (e.g. behind a TLS-terminating proxy that you
 * trust, or an air-gapped network) — browsers refuse Secure cookies over http.
 */
function cookieSecure() {
  if (process.env.OPSCRAFT_INSECURE_COOKIES === "true") return false;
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
    ip: clientIpFrom(hdrs),
    lastActiveAt: new Date(),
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
  "id" | "email" | "name" | "role" | "team" | "accent" | "timezone" | "locale" | "telegramChatId" | "mustChangePassword"
> & { preferences: Preferences };

const sessionUserColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  role: users.role,
  team: users.team,
  accent: users.accent,
  timezone: users.timezone,
  locale: users.locale,
  telegramChatId: users.telegramChatId,
  mustChangePassword: users.mustChangePassword,
  preferences: users.preferences,
  active: users.active,
};

function toSessionUser(row: Omit<SessionUser, "preferences"> & { active: boolean; preferences: Partial<Preferences> }): SessionUser {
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
    mustChangePassword: row.mustChangePassword,
    preferences: readPreferences(row.preferences),
  };
}

/**
 * Idle timeout in minutes (default 12h ≈ one working day). A session that has
 * seen no authenticated request for this long is rejected even though its
 * absolute 14-day expiry has not passed — protects shared NOC workstations.
 * SESSION_IDLE_MINUTES=0 disables it.
 */
export function sessionIdleMinutes(raw = process.env.SESSION_IDLE_MINUTES) {
  if (raw === undefined || raw === "") return 720;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : 720;
}

export function isSessionIdle(lastActiveAt: Date | null, createdAt: Date, now = Date.now(), idleMinutes = sessionIdleMinutes()) {
  if (idleMinutes === 0) return false;
  const reference = (lastActiveAt ?? createdAt).getTime();
  return now - reference > idleMinutes * 60_000;
}

// Writing last_active_at on every request would turn reads into writes; one
// touch per session per minute is plenty for a timeout measured in hours.
const TOUCH_INTERVAL_MS = 60_000;

/** Prefix that identifies a personal API token in `Authorization: Bearer …`. */
export const API_TOKEN_PREFIX = "odk_";

export function generateApiToken() {
  const token = `${API_TOKEN_PREFIX}${randomBytes(24).toString("base64url")}`;
  return { token, prefix: token.slice(0, 10), hash: hashToken(token) };
}

export type AuthContext = { user: SessionUser; via: "session" | "token"; readOnly: boolean };

async function userFromApiToken(token: string): Promise<AuthContext | null> {
  const rows = await db
    .select({ ...sessionUserColumns, tokenId: apiTokens.id, readOnly: apiTokens.readOnly, lastUsedAt: apiTokens.lastUsedAt })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(
      and(
        eq(apiTokens.tokenHash, hashToken(token)),
        isNull(apiTokens.revokedAt),
        or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, new Date())),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row || !row.active) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, row.tokenId));
  }
  return { user: toSessionUser(row), via: "token", readOnly: row.readOnly };
}

/**
 * Resolves the caller: `Authorization: Bearer odk_…` (scripts, CI, bots)
 * first, then the session cookie (browser). Looked up once per page render.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  // Permission checks read this cache synchronously; refreshing it here makes
  // a change made on one replica reach the others within the cache TTL.
  await getMatrix();

  const hdrs = await headers();
  const authorization = hdrs.get("authorization");
  if (authorization?.toLowerCase().startsWith("bearer ")) {
    const token = authorization.slice(7).trim();
    if (token.startsWith(API_TOKEN_PREFIX)) return userFromApiToken(token);
    return null;
  }

  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const sessionId = hashToken(token);
  const rows = await db
    .select({ ...sessionUserColumns, lastActiveAt: sessions.lastActiveAt, sessionCreatedAt: sessions.createdAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row || !row.active) return null;

  if (isSessionIdle(row.lastActiveAt, row.sessionCreatedAt)) {
    await db.delete(sessions).where(eq(sessions.id, sessionId));
    return null;
  }
  if (!row.lastActiveAt || Date.now() - row.lastActiveAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.update(sessions).set({ lastActiveAt: new Date() }).where(eq(sessions.id, sessionId));
  }
  return { user: toSessionUser(row), via: "session", readOnly: false };
});

export async function getCurrentUser(): Promise<SessionUser | null> {
  const context = await getAuthContext();
  return context?.user ?? null;
}

/**
 * The signed-in user of a console page. Every page calls this itself: a layout
 * is skipped on client-side navigation, so a check there protects nothing.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/password");
  return user;
}

/** The signed-in user of a page that belongs to a section; the overview when it is switched off for them. */
export async function requireSection(section: SectionKey): Promise<SessionUser> {
  const user = await requireUser();
  if (!(await sectionsFor(user.role)).has(section)) redirect("/");
  return user;
}

export async function currentSessionId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? hashToken(token) : null;
}

export async function listSessions(userId: number) {
  const [current, rows] = await Promise.all([
    currentSessionId(),
    db
      .select()
      .from(sessions)
      .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
      .orderBy(desc(sessions.createdAt))
      .limit(25),
  ]);
  // The id is the hash a session is looked up by, so only a stub of it leaves the server.
  return rows
    .filter((row) => !isSessionIdle(row.lastActiveAt, row.createdAt))
    .map((row) => ({ id: row.id.slice(0, 12), current: row.id === current, userAgent: row.userAgent, ip: row.ip, createdAt: row.createdAt, lastActiveAt: row.lastActiveAt ?? row.createdAt }));
}

/* ------------------------------------------------------- 2FA login challenge */

// Issued after a correct password when the account has TOTP enabled, so a
// session is only created once the second factor is verified too.
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export async function createLoginChallenge(userId: number): Promise<string> {
  const token = randomBytes(24).toString("hex");
  await db.insert(loginChallenges).values({
    tokenHash: hashToken(token),
    userId,
    expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
  });
  return token;
}

/** Resolves a pending challenge without consuming it, so a mistyped code can be retried. */
export async function peekLoginChallenge(token: string): Promise<number | null> {
  const [row] = await db
    .select({ userId: loginChallenges.userId })
    .from(loginChallenges)
    .where(and(eq(loginChallenges.tokenHash, hashToken(token)), gt(loginChallenges.expiresAt, new Date())))
    .limit(1);
  return row?.userId ?? null;
}

/** Single use: returns false when another request already redeemed it. */
export async function consumeLoginChallenge(token: string): Promise<boolean> {
  const rows = await db
    .delete(loginChallenges)
    .where(eq(loginChallenges.tokenHash, hashToken(token)))
    .returning({ userId: loginChallenges.userId });
  return rows.length > 0;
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
