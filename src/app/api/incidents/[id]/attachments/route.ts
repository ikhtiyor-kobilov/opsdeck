import { eq } from "drizzle-orm";
import { db } from "@/db";
import { incidentAttachments, incidentUpdates, incidents } from "@/db/schema";
import { apiError, json, withWriter } from "@/lib/api";

export const dynamic = "force-dynamic";

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export const POST = withWriter(async ({ user, request, params }) => {
  const incidentId = Number(params.id as string);
  if (!Number.isInteger(incidentId)) return apiError("Invalid incident id", 400);

  const current = await db.select().from(incidents).where(eq(incidents.id, incidentId)).limit(1);
  if (!current[0]) return apiError("Incident not found", 404);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return apiError("Expected multipart/form-data", 400);
  }

  const file = form.get("file");
  if (!(file instanceof File)) return apiError("Missing file", 400);
  if (file.size === 0) return apiError("File is empty", 400);
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return apiError(`File exceeds the ${MAX_ATTACHMENT_BYTES / 1024 / 1024}MB limit`, 413);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const [attachment] = await db
    .insert(incidentAttachments)
    .values({
      incidentId,
      authorId: user.id,
      authorName: user.name,
      filename: file.name.slice(0, 200) || "upload",
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      dataBase64: buffer.toString("base64"),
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
