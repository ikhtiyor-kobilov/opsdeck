import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createLoginChallenge, createSession, logActivity, verifyPassword } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";
import { apiError, json, readBody } from "@/lib/api";
import { loginSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const globalForLogin = globalThis as typeof globalThis & {
  __opsdeckLoginAttempts?: Map<string, { count: number; resetAt: number }>;
  __opsdeckLoginPruneTimer?: ReturnType<typeof setInterval>;
};

const attempts = globalForLogin.__opsdeckLoginAttempts ?? new Map<string, { count: number; resetAt: number }>();
globalForLogin.__opsdeckLoginAttempts = attempts;

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 8;

// Failed/abandoned attempts never call attempts.delete(), so without pruning
// this map grows unbounded under sustained scanning from many source IPs.
if (!globalForLogin.__opsdeckLoginPruneTimer) {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of attempts) {
      if (entry.resetAt < now) attempts.delete(key);
    }
  }, WINDOW_MS);
  if (typeof timer.unref === "function") timer.unref();
  globalForLogin.__opsdeckLoginPruneTimer = timer;
}

function rateLimited(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS;
}

export async function POST(request: Request) {
  try {
    await ensureBootstrap();
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    if (rateLimited(ip)) {
      return apiError("Too many attempts. Try again in a minute.", 429);
    }

    const { email, password } = await readBody(request, loginSchema);
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    const user = rows[0];

    if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
      return apiError("Invalid email or password", 401);
    }

    attempts.delete(ip);

    if (user.totpEnabled) {
      // Password is correct but a second factor is still required — no
      // session yet. /api/auth/login/totp redeems this challenge.
      const challenge = createLoginChallenge(user.id);
      return json({ requiresTotp: true, challenge });
    }

    await createSession(user.id);
    await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, user.id));
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "signed in",
      entity: "session",
      entityId: user.id,
      summary: `${user.name} signed in to the console`,
    });

    return json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Authentication")) {
      return apiError(error.message, 401);
    }
    console.error("[login]", error);
    return apiError("Login failed", 500);
  }
}
