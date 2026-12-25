import { z } from "zod";
import { apiError, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { CONTENT_KINDS, deleteContent, HAND_OVER, listContent, MAX_BULK, reassignContent } from "@/lib/content-admin";
import { VISIBILITIES } from "@/lib/knowledge/options";
import { pageOf } from "@/lib/paging";

export const dynamic = "force-dynamic";

const ids = z.array(z.number().int().positive()).min(1).max(MAX_BULK);

export const GET = withPermission("workspace:manage", async ({ user, request }) => {
  const params = new URL(request.url).searchParams;
  const kind = CONTENT_KINDS.find((value) => value === params.get("kind"));
  if (!kind) return apiError(`Unknown kind. Available: ${CONTENT_KINDS.join(", ")}`, 404);
  return json(await listContent(kind, user.id, params.get("q") ?? undefined, { page: pageOf(params.get("page")), strict: true }));
});

export const PATCH = withPermission("workspace:manage", async ({ user, request }) => {
  const input = await readBody(request, z.object({ kind: z.enum(HAND_OVER), ids, ownerId: z.number().int().positive().optional(), visibility: z.enum(VISIBILITIES).optional() }));
  if (!input.ownerId && !input.visibility) return apiError("Nothing to change", 400);
  const result = await reassignContent(input.kind, input.ids, user, input);
  if (!result) return apiError("Member not found", 404);
  const entity = { notes: "note", documents: "document", sheets: "sheet" }[input.kind];
  for (const record of result.changed) await audit(user, "updated", entity, record.id, result.owner ? `handed “${record.title}” over to ${result.owner}` : `changed who sees “${record.title}”`);
  return json({ changed: result.changed.length });
});

export const DELETE = withPermission("workspace:manage", async ({ user, request }) => {
  const input = await readBody(request, z.object({ kind: z.enum(CONTENT_KINDS), ids }));
  const gone = await deleteContent(input.kind, input.ids, user.id);
  // One line per record: the audit log is the only trace that is left of them.
  for (const record of gone) await audit(user, "deleted", record.entity, record.id, record.title === null ? `deleted a private record of ${record.owner ?? "a former member"} in the control panel` : `deleted “${record.title}” in the control panel`);
  return json({ deleted: gone.length });
});
