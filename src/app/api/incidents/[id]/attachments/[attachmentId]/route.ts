import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { incidentAttachments } from "@/db/schema";
import { apiError, withAuth, withWriter } from "@/lib/api";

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
    headers: {
      "content-type": row.mimeType,
      "content-length": String(row.size),
      "content-disposition": `inline; filename="${encodeURIComponent(row.filename)}"`,
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
});

export const DELETE = withWriter(async ({ params }) => {
  const incidentId = Number(params.id as string);
  const attachmentId = Number(params.attachmentId as string);
  if (!Number.isInteger(incidentId) || !Number.isInteger(attachmentId)) {
    return apiError("Invalid id", 400);
  }

  const [deleted] = await db
    .delete(incidentAttachments)
    .where(and(eq(incidentAttachments.id, attachmentId), eq(incidentAttachments.incidentId, incidentId)))
    .returning();
  if (!deleted) return apiError("Attachment not found", 404);

  return new Response(null, { status: 204 });
}, "incident:command");
