import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { files } from "@/db/schema";
import { apiError, json, withAuth } from "@/lib/api";
import { audit } from "@/lib/audit";
import { MAX_FILE_BYTES } from "@/lib/knowledge/options";
import { listFiles } from "@/lib/knowledge/queries";
import { apiSlice, pageFacts } from "@/lib/paging";
import { hasPermission } from "@/lib/rbac";
import { sectionsFor } from "@/lib/settings";
import { readUpload } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user, request }) => {
  if (!(await sectionsFor(user.role)).has("files")) return apiError("This section is switched off for your role", 403);
  const params = new URL(request.url).searchParams;
  const list = await listFiles({ q: params.get("q") ?? undefined, type: params.get("type") ?? undefined }, apiSlice(params));
  return json({ files: list.rows, ...pageFacts(list) });
});

/** Any text a person may write can hold a picture, so any of the writing permissions is enough. */
const WRITERS = ["document:write", "note:write", "sheet:write", "task:manage", "content:write"];

export const POST = withAuth(async ({ user, request }) => {
  const listed = new URL(request.url).searchParams.get("listed") === "1";
  if (!(listed ? ["document:write"] : WRITERS).some((permission) => hasPermission(user.role, permission))) return apiError("Insufficient permissions", 403);
  const upload = await readUpload(request, MAX_FILE_BYTES);
  const [file] = await db
    .insert(files)
    .values({ key: randomUUID(), name: upload.name, mimeType: upload.mimeType, size: upload.data.byteLength, data: upload.data, listed, ownerId: user.id, ownerName: user.name })
    .returning({ id: files.id, key: files.key, name: files.name, mimeType: files.mimeType, size: files.size });
  if (listed) await audit(user, "created", "file", file!.id, `uploaded file “${file!.name}”`);
  return json({ file: { ...file!, url: `/api/files/${file!.key}` } }, 201);
});
