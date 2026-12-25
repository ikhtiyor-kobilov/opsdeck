import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { documentRevisions, documents } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { canChange, canControl, canSee } from "@/lib/knowledge/access";
import type { DocumentKind } from "@/lib/knowledge/options";
import { getText, listNotes, listPapers } from "@/lib/knowledge/queries";
import { baseVersion, noteSchema, paperSchema } from "@/lib/knowledge/validation";
import { noteTitle } from "@/lib/markdown";
import { apiSlice, pageFacts } from "@/lib/paging";

/**
 * Notes and documents share a table and these handlers; what differs is the
 * schema, the permission, and that only documents keep their earlier versions.
 */
const SECTIONS = {
  notes: { schema: noteSchema, permission: "note:write", entity: "note", missing: "Note not found" },
  documents: { schema: paperSchema, permission: "document:write", entity: "document", missing: "Document not found" },
} as const;
type Section = keyof typeof SECTIONS;

// Large enough for the longest text in letters that take several bytes each.
const TEXT_BODY_LIMIT = 1_500_000;

type Input = { title: string; body: string; tags: string[]; visibility: "private" | "team"; pinned: boolean; kind?: DocumentKind; folder?: string | null };

export function collectionRoutes(section: Section) {
  const { schema, permission, entity } = SECTIONS[section];
  const GET = withAuth(async ({ user, request }) => {
    const params = new URL(request.url).searchParams;
    const filter = { q: params.get("q") ?? undefined, tag: params.get("tag") ?? undefined, mine: params.get("mine") === "1" };
    const list = section === "notes" ? await listNotes(user.id, filter, apiSlice(params)) : await listPapers(user.id, { ...filter, kind: params.get("kind") ?? undefined, folder: params.get("folder") ?? undefined }, apiSlice(params));
    return json({ [section]: list.rows, ...pageFacts(list) });
  });
  const POST = withPermission(permission, async ({ user, request }) => {
    const input = (await readBody(request, schema, TEXT_BODY_LIMIT)) as Input;
    const title = input.title || noteTitle(input.body);
    if (!title && !input.body.trim()) return apiError("Write something first", 422);
    const row = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(documents)
        .values({ ...input, kind: input.kind ?? "note", title, ownerId: user.id, ownerName: user.name, updatedByName: user.name })
        .returning();
      if (section === "documents") await tx.insert(documentRevisions).values({ documentId: created!.id, version: 1, title, body: input.body, editorName: user.name });
      return created!;
    });
    // What a private note says is nobody else's business, the audit log included.
    if (row.visibility === "team") await audit(user, "created", entity, row.id, `created ${entity} “${row.title}”`);
    return json({ item: row }, 201);
  });
  return { GET, POST };
}

export function itemRoutes(section: Section) {
  const { schema, permission, entity, missing } = SECTIONS[section];
  const patchSchema = editOf(schema as unknown as z.ZodObject<z.ZodRawShape>).extend(baseVersion.shape);

  const GET = withAuth(async ({ user, params }) => {
    const row = await getText(idParam(params), section);
    // A private record of somebody else is reported as absent, not as forbidden.
    if (!row || !canSee(row, user)) return apiError(missing, 404);
    return json({ item: row });
  });

  const PATCH = withPermission(permission, async ({ user, request, params }) => {
    const id = idParam(params);
    const { baseVersion: base, ...input } = (await readBody(request, patchSchema, TEXT_BODY_LIMIT)) as Partial<Input> & { baseVersion?: number };
    const current = await getText(id, section);
    if (!current || !canSee(current, user)) return apiError(missing, 404);
    if (!canChange(current, user, permission)) return apiError("Insufficient permissions", 403);
    if (input.visibility && input.visibility !== current.visibility && !canControl(current, user)) return apiError("Only the owner can change who sees this", 403);

    const body = input.body ?? current.body;
    const title = section === "notes" ? (input.title ?? current.title) || noteTitle(body) : (input.title ?? current.title);
    const changed = body !== current.body || title !== current.title;
    const row = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(documents)
        // Pinning or tagging is not an edit: it must not push the text to the top of the list.
        .set({ ...input, title, ...(changed ? { version: current.version + 1, updatedByName: user.name, updatedAt: new Date() } : {}) })
        // The version in the filter turns "somebody saved in between" into no match, even for two requests at once.
        .where(and(eq(documents.id, id), eq(documents.version, base ?? current.version)))
        .returning();
      if (updated && changed && section === "documents") await tx.insert(documentRevisions).values({ documentId: id, version: updated.version, title, body, editorName: user.name });
      return updated;
    });
    if (!row) return apiError("Somebody saved this text while you were editing. Copy your changes and reload the page.", 409);
    if (section === "documents" && changed && row.visibility === "team") await audit(user, "updated", entity, id, `updated ${entity} “${row.title}”`);
    return json({ item: row });
  });

  const DELETE = withAuth(async ({ user, params }) => {
    const id = idParam(params);
    const current = await getText(id, section);
    if (!current || !canSee(current, user)) return apiError(missing, 404);
    if (!canControl(current, user)) return apiError("Only the owner or an editor can delete this", 403);
    await db.delete(documents).where(eq(documents.id, id));
    if (current.visibility === "team") await audit(user, "deleted", entity, id, `deleted ${entity} “${current.title}”`);
    return json({ ok: true });
  });
  return { GET, PATCH, DELETE };
}
