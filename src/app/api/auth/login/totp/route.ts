import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  consumeLoginChallenge,
  createSession,
  logActivity,
  peekLoginChallenge,
} from "@/lib/auth";
import { apiError, json, readBody } from "@/lib/api";
import { isRateLimited } from "@/lib/security";
import { consumeBackupCode, verifyTotp } from "@/lib/totp";
import { totpLoginSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const BUCKET = "login-totp";
const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 8;

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    if (isRateLimited(BUCKET, ip, MAX_ATTEMPTS, WINDOW_MS)) {
      return apiError("Too many attempts. Try again in a minute.", 429);
    }

    const { challenge, code } = await readBody(request, totpLoginSchema);
    const userId = peekLoginChallenge(challenge);
    if (!userId) {
      return apiError("This login attempt expired. Sign in again.", 401);
    }

    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const user = rows[0];
    if (!user || !user.active || !user.totpEnabled || !user.totpSecret) {
      return apiError("This login attempt expired. Sign in again.", 401);
    }

    const isSixDigit = /^\d{6}$/.test(code.trim());
    let viaBackupCode = false;

    if (isSixDigit) {
      if (!verifyTotp(user.totpSecret, code)) {
        return apiError("Invalid code", 401);
      }
    } else {
      const remaining = consumeBackupCode(user.totpBackupCodes ?? [], code);
      if (!remaining) {
        return apiError("Invalid code", 401);
      }
      await db.update(users).set({ totpBackupCodes: remaining }).where(eq(users.id, user.id));
      viaBackupCode = true;
    }

    consumeLoginChallenge(challenge);
    await createSession(user.id);
    await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, user.id));
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "signed in",
      entity: "session",
      entityId: user.id,
      summary: viaBackupCode
        ? `${user.name} signed in using a 2FA recovery code`
        : `${user.name} signed in to the console`,
    });

    return json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      usedBackupCode: viaBackupCode,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Authentication")) {
      return apiError(error.message, 401);
    }
    console.error("[login/totp]", error);
    return apiError("Login failed", 500);
  }
}
