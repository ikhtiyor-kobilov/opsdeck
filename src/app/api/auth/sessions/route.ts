import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { json, withAuth } from "@/lib/api";
import { SESSION_COOKIE } from "@/lib/auth";

export const dynamic = "force-dynamic";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export const GET = withAuth(async ({ user }) => {
  const jar = await cookies();
  const currentId = jar.get(SESSION_COOKIE)?.value
    ? hashToken(jar.get(SESSION_COOKIE)!.value)
    : null;

  const rows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.userId, user.id))
    .orderBy(desc(sessions.createdAt))
    .limit(25);

  return json({
    sessions: rows.map((row) => ({
      id: row.id.slice(0, 12),
      current: row.id === currentId,
      userAgent: row.userAgent,
      ip: row.ip,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    })),
  });
});

export const DELETE = withAuth(async ({ user }) => {
  const jar = await cookies();
  const currentToken = jar.get(SESSION_COOKIE)?.value;
  const currentId = currentToken ? hashToken(currentToken) : null;

  await db
    .delete(sessions)
    .where(
      and(
        eq(sessions.userId, user.id),
        currentId ? ne(sessions.id, currentId) : undefined,
      ),
    );

  return json({ ok: true, revokedOthers: true });
});
