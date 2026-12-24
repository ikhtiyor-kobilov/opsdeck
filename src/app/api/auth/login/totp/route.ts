import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { apiError, handleError, json, readBody } from "@/lib/api";
import { consumeLoginChallenge, createSession, logActivity, peekLoginChallenge } from "@/lib/auth";
import { clearRateLimit, hitRateLimit } from "@/lib/rate-limit";
import { consumeBackupCode, verifyTotp } from "@/lib/totp";
import { totpLoginSchema } from "@/lib/validation";
import { startPath } from "@/lib/settings";

export const dynamic = "force-dynamic";

const EXPIRED = "This login attempt expired. Sign in again.";

export async function POST(request: Request) {
  try {
    const { challenge, code } = await readBody(request, totpLoginSchema);
    const userId = await peekLoginChallenge(challenge);
    if (!userId) return apiError(EXPIRED, 401);

    // Keyed on the account, not on the challenge: whoever knows the password
    // can mint new challenges at will and must not get fresh guesses with each.
    const limitKey = `totp:${userId}`;
    if (await hitRateLimit(limitKey, 8, 300)) {
      return apiError("Too many attempts. Try again in a minute.", 429);
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user || !user.active || !user.totpEnabled || !user.totpSecret) return apiError(EXPIRED, 401);

    let viaBackupCode = false;
    if (/^\d{6}$/.test(code.trim())) {
      if (!verifyTotp(user.totpSecret, code)) return apiError("Invalid code", 401);
    } else {
      const remaining = consumeBackupCode(user.totpBackupCodes ?? [], code);
      if (!remaining) return apiError("Invalid code", 401);
      await db.update(users).set({ totpBackupCodes: remaining }).where(eq(users.id, user.id));
      viaBackupCode = true;
    }

    if (!(await consumeLoginChallenge(challenge))) return apiError(EXPIRED, 401);
    await clearRateLimit(limitKey);
    await createSession(user.id);
    await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, user.id));
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "signed in",
      entity: "session",
      entityId: user.id,
      summary: viaBackupCode ? "signed in with a 2FA recovery code" : "signed in to the console",
    });

    return json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      usedBackupCode: viaBackupCode,
      start: await startPath(user),
    });
  } catch (error) {
    return handleError(error);
  }
}
