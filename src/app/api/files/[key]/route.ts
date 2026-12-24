import { eq } from "drizzle-orm";
import { db } from "@/db";
import { files } from "@/db/schema";
import { apiError, json, withAuth } from "@/lib/api";
import { audit } from "@/lib/audit";
import { attachmentHeaders } from "@/lib/attachments";
import { getFile } from "@/lib/knowledge/queries";
import { hasPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request, params }) => {
  const etag = `"${String(params.key)}"`;
  // The bytes behind a key never change, so a known tag is always current. It is
  // still asked for every time: signing out has to end access to the picture too.
  const cache = { etag, "cache-control": "private, no-cache" };
  if (request.headers.get("if-none-match") === etag) {
    const [known] = await db.select({ id: files.id }).from(files).where(eq(files.key, String(params.key))).limit(1);
    if (known) return new Response(null, { status: 304, headers: cache });
  }
  const file = await getFile(String(params.key));
  if (!file) return apiError("File not found", 404);
  return new Response(new Uint8Array(file.data), {
    headers: { ...attachmentHeaders(file.name, file.mimeType), ...cache, "content-length": String(file.size) },
  });
});

export const DELETE = withAuth(async ({ user, params }) => {
  const file = await getFile(String(params.key));
  if (!file) return apiError("File not found", 404);
  if (file.ownerId !== user.id && !(file.listed && hasPermission(user.role, "content:delete"))) return apiError("Only the owner or an editor can delete this", 403);
  await db.delete(files).where(eq(files.id, file.id));
  if (file.listed) await audit(user, "deleted", "file", file.id, `deleted file “${file.name}”`);
  return json({ ok: true });
});
