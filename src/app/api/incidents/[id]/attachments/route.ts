import { eq } from "drizzle-orm";
import { db } from "@/db";
import { incidentAttachments, incidentUpdates, incidents } from "@/db/schema";
import { apiError, json, withWriter } from "@/lib/api";
import { readUpload } from "@/lib/uploads";

export const dynamic = "force-dynamic";

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export const POST = withWriter(async ({ user, request, params }) => {
  const incidentId = Number(params.id as string);
  if (!Number.isInteger(incidentId)) return apiError("Invalid incident id", 400);

  const current = await db.select().from(incidents).where(eq(incidents.id, incidentId)).limit(1);
  if (!current[0]) return apiError("Incident not found", 404);

  const file = await readUpload(request, MAX_ATTACHMENT_BYTES);
  const [attachment] = await db
    .insert(incidentAttachments)
    .values({
      incidentId,
      authorId: user.id,
      authorName: user.name,
      filename: file.name,
      mimeType: file.mimeType,
      size: file.data.byteLength,
      dataBase64: file.data.toString("base64"),
    })
    .returning({
      id: incidentAttachments.id,
      filename: incidentAttachments.filename,
      mimeType: incidentAttachments.mimeType,
      size: incidentAttachments.size,
      authorName: incidentAttachments.authorName,
      createdAt: incidentAttachments.createdAt,
    });

  await db.insert(incidentUpdates).values({
    incidentId,
    authorId: user.id,
    authorName: user.name,
    status: null,
    body: `Attached ${attachment.filename}.`,
  });

  return json({ attachment }, 201);
}, "incident:command");
