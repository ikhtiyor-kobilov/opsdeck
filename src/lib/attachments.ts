/** Types a browser only displays. HTML, SVG and XML can run scripts with the reader's session. */
const DISPLAYED = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"]);

/**
 * Response headers for a file somebody uploaded. The type comes from the
 * uploader, so it is trusted only when it is on the list; anything else is a
 * download without a type.
 */
export function attachmentHeaders(filename: string, mimeType: string): Record<string, string> {
  const type = mimeType.split(";")[0]!.trim().toLowerCase();
  const text = type === "text/plain" || type === "text/csv" || type === "text/x-log";
  const shown = text || DISPLAYED.has(type);
  // RFC 5987: the plain name is for old clients, the encoded one keeps every alphabet.
  const plain = filename.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  const encoded = encodeURIComponent(filename.toWellFormed()).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return {
    "content-type": text ? "text/plain; charset=utf-8" : shown ? type : "application/octet-stream",
    "content-disposition": `${shown ? "inline" : "attachment"}; filename="${plain}"; filename*=UTF-8''${encoded}`,
    "x-content-type-options": "nosniff",
  };
}
