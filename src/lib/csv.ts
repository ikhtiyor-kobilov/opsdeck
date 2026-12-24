/** RFC 4180 CSV, plus protection against spreadsheet formula injection. */

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = value instanceof Date ? value.toISOString() : Array.isArray(value) ? value.join("; ") : String(value);
  // Excel and Sheets execute cells that start with these characters.
  if ((typeof value === "string" || Array.isArray(value)) && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const lines = [columns.join(","), ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(","))];
  return csvFile(lines);
}

/** The BOM makes Excel read Cyrillic and Uzbek letters as UTF-8. */
export function csvFile(lines: string[]): string {
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
