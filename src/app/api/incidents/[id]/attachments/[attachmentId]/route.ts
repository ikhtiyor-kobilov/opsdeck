import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { incidentAttachments, incidentUpdates } from "@/db/schema";
import { apiError, withAuth, withWriter } from "@/lib/api";
import { attachmentHeaders } from "@/lib/attachments";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ params }) => {
  const incidentId = Number(params.id as string);
  const attachmentId = Number(params.attachmentId as string);
  if (!Number.isInteger(incidentId) || !Number.isInteger(attachmentId)) {
    return apiError("Invalid id", 400);
  }

  const [row] = await db
    .select()
    .from(incidentAttachments)
    .where(and(eq(incidentAttachments.id, attachmentId), eq(incidentAttachments.incidentId, incidentId)))
    .limit(1);
  if (!row) return apiError("Attachment not found", 404);

  const bytes = Buffer.from(row.dataBase64, "base64");
  return new Response(bytes, {
    headers: { ...attachmentHeaders(row.filename, row.mimeType), "content-length": String(bytes.byteLength) },
  });
});

export const DELETE = withWriter(async ({ user, params }) => {
  const incidentId = Number(params.id as string);
  const attachmentId = Number(params.attachmentId as string);
  if (!Number.isInteger(incidentId) || !Number.isInteger(attachmentId)) {
    return apiError("Invalid id", 400);
  }

  const [deleted] = await db
    .delete(incidentAttachments)
    .where(and(eq(incidentAttachments.id, attachmentId), eq(incidentAttachments.incidentId, incidentId)))
    .returning({ filename: incidentAttachments.filename });
  if (!deleted) return apiError("Attachment not found", 404);
  await db.insert(incidentUpdates).values({ incidentId, authorId: user.id, authorName: user.name, status: null, body: `Removed the file ${deleted.filename}.` });

  return new Response(null, { status: 204 });
}, "incident:command");
