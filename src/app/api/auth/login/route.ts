import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { apiError, handleError, json, readBody } from "@/lib/api";
import { createLoginChallenge, createSession, hashPassword, logActivity, verifyPassword } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";
import { clearRateLimit, hitRateLimit } from "@/lib/rate-limit";
import { clientIpFrom } from "@/lib/request-ip";
import { loginSchema } from "@/lib/validation";
import { startPath } from "@/lib/settings";

export const dynamic = "force-dynamic";

// Unknown accounts are checked against this throw-away hash so they take as long
// as real ones; response timing must not reveal which e-mail addresses exist.
let decoyHash: string | undefined;
const decoy = () => (decoyHash ??= hashPassword(randomUUID()));

export async function POST(request: Request) {
  try {
    await ensureBootstrap();
    const { email: rawEmail, password } = await readBody(request, loginSchema);
    const email = rawEmail.toLowerCase();
    const ip = clientIpFrom(request.headers);

    // One bucket per account stops brute force, one per address stops password
    // spraying across accounts. "direct" means no trusted proxy is configured,
    // so everybody shares that bucket and it gets a far higher ceiling.
    const accountKey = `login:${ip}|${email}`;
    const [accountLimited, addressLimited] = await Promise.all([
      hitRateLimit(accountKey, 8, 60),
      hitRateLimit(`login:${ip}`, ip === "direct" ? 200 : 40, 60),
    ]);
    if (accountLimited || addressLimited) {
      return apiError("Too many attempts. Try again in a minute.", 429);
    }

    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const passwordOk = verifyPassword(password, user?.passwordHash ?? decoy());
    if (!user || !user.active || !passwordOk) {
      return apiError("Invalid email or password", 401);
    }

    await clearRateLimit(accountKey);

    if (user.totpEnabled) {
      // Password is right but a second factor is still required, so no session yet.
      return json({ requiresTotp: true, challenge: await createLoginChallenge(user.id) });
    }

    await createSession(user.id);
    await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, user.id));
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "signed in",
      entity: "session",
      entityId: user.id,
      summary: "signed in to the console",
    });

    return json({ user: { id: user.id, name: user.name, email: user.email, role: user.role }, start: await startPath(user) });
  } catch (error) {
    return handleError(error);
  }
}
