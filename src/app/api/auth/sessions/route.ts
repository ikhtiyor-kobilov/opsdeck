import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { json, withAuth } from "@/lib/api";
import { audit } from "@/lib/audit";
import { currentSessionId, listSessions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user }) => json({ sessions: await listSessions(user.id) }));

/** Signs out every other device. */
export const DELETE = withAuth(async ({ user }) => {
  const current = await currentSessionId();
  await db.delete(sessions).where(and(eq(sessions.userId, user.id), current ? ne(sessions.id, current) : undefined));
  await audit(user, "removed", "session", user.id, "signed out their other devices");
  return json({ ok: true });
});
