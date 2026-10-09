import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { logActivity, verifyPassword } from "@/lib/auth";
import { apiError, json, readBody, withAuth } from "@/lib/api";
import { generateBackupCodes, generateTotpSecret, hashBackupCode, totpUri, verifyTotp } from "@/lib/totp";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user }) => {
  const rows = await db
    .select({ totpSecret: users.totpSecret, totpEnabled: users.totpEnabled })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  const row = rows[0];
  return json({
    enabled: row?.totpEnabled ?? false,
    pending: Boolean(row?.totpSecret) && !row?.totpEnabled,
  });
});

const bodySchema = z.object({
  action: z.enum(["setup", "enable", "disable", "regenerate-backup-codes"]),
  code: z.string().max(10).optional(),
  password: z.string().max(200).optional(),
});

export const POST = withAuth(async ({ user, request }) => {
  const input = await readBody(request, bodySchema);
  const rows = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
  const current = rows[0];
  if (!current) return apiError("User not found", 404);

  if (input.action === "setup") {
    if (current.totpEnabled) {
      return apiError("Two-factor authentication is already enabled. Disable it first to re-setup.", 422);
    }
    const secret = generateTotpSecret();
    await db.update(users).set({ totpSecret: secret, totpBackupCodes: [] }).where(eq(users.id, user.id));
    return json({ secret, uri: totpUri(secret, current.email) });
  }

  if (input.action === "enable") {
    if (current.totpEnabled) return apiError("Already enabled", 422);
    if (!current.totpSecret) return apiError("Call setup first", 422);
    if (!input.code || !verifyTotp(current.totpSecret, input.code)) {
      return apiError("Invalid code — check your authenticator app and try again", 401);
    }

    const backupCodes = generateBackupCodes();
    await db
      .update(users)
      .set({ totpEnabled: true, totpBackupCodes: backupCodes.map(hashBackupCode) })
      .where(eq(users.id, user.id));

    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "enabled",
      entity: "user",
      entityId: user.id,
      summary: `${user.name} turned on two-factor authentication`,
    });

    // Plaintext codes are returned exactly once — only the sha256 hashes are stored.
    return json({ ok: true, backupCodes });
  }

  if (input.action === "disable") {
    if (!current.totpEnabled) return apiError("Already disabled", 422);
    if (!input.password || !verifyPassword(input.password, current.passwordHash)) {
      return apiError("Incorrect password", 401);
    }

    await db
      .update(users)
      .set({ totpEnabled: false, totpSecret: null, totpBackupCodes: [] })
      .where(eq(users.id, user.id));

    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "disabled",
      entity: "user",
      entityId: user.id,
      summary: `${user.name} turned off two-factor authentication`,
    });

    return json({ ok: true });
  }

  // regenerate-backup-codes
  if (!current.totpEnabled) return apiError("Two-factor authentication is not enabled", 422);
  if (!input.password || !verifyPassword(input.password, current.passwordHash)) {
    return apiError("Incorrect password", 401);
  }

  const backupCodes = generateBackupCodes();
  await db
    .update(users)
    .set({ totpBackupCodes: backupCodes.map(hashBackupCode) })
    .where(eq(users.id, user.id));

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "regenerated",
    entity: "user",
    entityId: user.id,
    summary: `${user.name} regenerated their 2FA recovery codes`,
  });

  return json({ ok: true, backupCodes });
});
