import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens } from "@/db/schema";
import { apiError, json, readBody, withAuth } from "@/lib/api";
import { audit } from "@/lib/audit";
import { generateApiToken } from "@/lib/auth";
import { listTokens } from "@/lib/ops/queries";
import { tokenSchema } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user }) => json({ tokens: await listTokens(user.id) }));

export const POST = withAuth(async ({ user, request }) => {
  // A leaked token must not be able to mint itself a successor.
  if (request.headers.get("authorization")) return apiError("Create tokens from the console, not with another token", 403);
  const input = await readBody(request, tokenSchema);
  const [count] = await db.select({ n: sql<number>`count(*)::int` }).from(apiTokens).where(and(eq(apiTokens.userId, user.id), isNull(apiTokens.revokedAt)));
  if (Number(count?.n ?? 0) >= 20) return apiError("Revoke a token you no longer use first (limit: 20)", 409);

  const { token, prefix, hash } = generateApiToken();
  const [created] = await db
    .insert(apiTokens)
    .values({
      userId: user.id,
      name: input.name,
      prefix,
      tokenHash: hash,
      readOnly: input.readOnly,
      expiresAt: input.expiresInDays === null ? null : new Date(Date.now() + input.expiresInDays * 86_400_000),
    })
    .returning({ id: apiTokens.id, name: apiTokens.name });
  await audit(user, "created", "token", created!.id, `created API token “${created!.name}”`);
  return json({ token }, 201);
});
