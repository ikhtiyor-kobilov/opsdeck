import { HttpError, readBytes } from "@/lib/api";

const starts = (data: Buffer, at: number, ...bytes: number[]) => bytes.every((byte, index) => data[at + index] === byte);

/** The picture format the bytes really are, whatever the name or the sender claims. */
export function imageType(data: Buffer): string | null {
  if (starts(data, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(data, 0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (data.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (data.subarray(0, 4).toString("latin1") === "RIFF" && data.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/** Trusts the claimed type for everything but pictures, which are shown inline. */
export function fileType(data: Buffer, claimed: string): string {
  const image = imageType(data);
  if (image) return image;
  const type = claimed.split(";")[0]!.trim().toLowerCase();
  return !type || type.startsWith("image/") ? "application/octet-stream" : type.slice(0, 120);
}

export type Upload = { name: string; mimeType: string; data: Buffer };

/** The `file` field of a multipart request, read up to a limit. */
export async function readUpload(request: Request, maxBytes: number): Promise<Upload> {
  const tooLarge = `File exceeds the ${maxBytes / 1024 / 1024}MB limit`;
  // The multipart framing needs a little room of its own.
  const body = await readBytes(request, maxBytes + 64 * 1024, tooLarge);
  let form: FormData;
  try {
    form = await new Response(body, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
  } catch {
    throw new HttpError("Expected multipart/form-data", 400);
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError("Missing file", 400);
  if (file.size === 0) throw new HttpError("File is empty", 400);
  if (file.size > maxBytes) throw new HttpError(tooLarge, 413);
  const data = Buffer.from(await file.arrayBuffer());
  return { name: file.name.trim().slice(0, 200) || "upload", mimeType: fileType(data, file.type), data };
}
