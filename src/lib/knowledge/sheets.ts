/** The shape of a table: typed columns, and rows keyed by column id. */

export const COLUMN_TYPES = ["text", "number", "date", "checkbox", "select", "link", "image"] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export type SheetColumn = { id: string; name: string; type: ColumnType; options?: string[] };
export type CellValue = string | number | boolean | null;
export type SheetCells = Record<string, CellValue>;

export const MAX_COLUMNS = 40;
export const MAX_ROWS = 5_000;
/** Rows sent in one request, so an import of any size stays under the body limit. */
export const ROWS_PER_REQUEST = 250;
export const MAX_CELL_LENGTH = 2_000;

export const FILE_URL = /^\/api\/files\/[0-9a-f-]{36}$/;

const pad = (value: number) => String(value).padStart(2, "0");

/** Dates arrive as people write them: 2026-12-24, 24.12.2026, 24/12/2026. */
export function parseDate(raw: string): string | null {
  const text = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  const local = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text);
  const [year, month, day] = iso ? [iso[1], iso[2], iso[3]].map(Number) : local ? [local[3], local[2], local[1]].map(Number) : [];
  if (!year || !month || !day) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  // 31.02 rolls over to March; that is a typo, not a date.
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** "1 234,5" and "1,234.5" are both 1234.5. */
export function parseNumber(raw: string): number | null {
  let text = raw.trim().replace(/[\s\u00a0\u202f]/g, "");
  if (!text) return null;
  const comma = text.lastIndexOf(",");
  const dot = text.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) text = comma > dot ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  else if (comma >= 0) text = text.indexOf(",") === comma ? text.replace(",", ".") : text.replace(/,/g, "");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

const YES = new Set(["true", "1", "yes", "ha", "да", "x", "✓", "+"]);

/**
 * What a typed or pasted text means in a column. Undefined = it does not fit,
 * so the caller can refuse it instead of silently storing something else.
 */
export function readCell(column: SheetColumn, raw: unknown): CellValue | undefined {
  if (raw === null || raw === undefined || raw === "") return null;
  if (column.type === "checkbox") return typeof raw === "boolean" ? raw : YES.has(String(raw).trim().toLowerCase());
  if (column.type === "number") return typeof raw === "number" ? (Number.isFinite(raw) ? raw : undefined) : (parseNumber(String(raw)) ?? undefined);
  const text = String(raw).trim().slice(0, MAX_CELL_LENGTH);
  if (!text) return null;
  switch (column.type) {
    case "date":
      return parseDate(text) ?? undefined;
    case "select":
      return column.options?.find((option) => option.toLowerCase() === text.toLowerCase());
    case "link":
      return /^(https?:\/\/|mailto:)/i.test(text) ? text : undefined;
    case "image":
      return FILE_URL.test(text) ? text : undefined;
    default:
      return text;
  }
}

/** Cells of columns the table does not have are dropped, values that do not fit are refused. */
export function readCells(columns: SheetColumn[], input: Record<string, unknown>): { cells: SheetCells; bad: string | null } {
  const cells: SheetCells = {};
  for (const column of columns) {
    if (!(column.id in input)) continue;
    const value = readCell(column, input[column.id]);
    if (value === undefined) return { cells, bad: column.name };
    cells[column.id] = value;
  }
  return { cells, bad: null };
}

/** Tabs are what Excel and Google Sheets put on the clipboard; CSV files use a comma or a semicolon. */
export function parseDelimited(text: string, delimiter = "\t"): string[][] {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
  for (let at = 0; at < source.length; at++) {
    const char = source[at]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[at + 1] === '"') {
        cell += '"';
        at++;
      } else quoted = false;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === delimiter || char === "\n") {
      rows.at(-1)!.push(cell);
      cell = "";
      if (char === "\n") rows.push([]);
    } else cell += char;
  }
  rows.at(-1)!.push(cell);
  return rows;
}

/** Excel writes semicolons where the comma is the decimal sign, which is most of our users. */
export function guessDelimiter(text: string): string {
  const [first = ""] = text.split(/\r?\n/, 1);
  const count = (char: string) => first.split(char).length;
  return [";", "\t", ","].reduce((best, char) => (count(char) > count(best) ? char : best), ",");
}

const filled = (value: unknown) => value !== null && value !== undefined && String(value).trim() !== "";

/** Picks the narrowest type every filled cell of an imported column fits. */
export function guessType(values: unknown[]): Pick<SheetColumn, "type" | "options"> {
  const known = values.filter(filled);
  if (known.length === 0) return { type: "text" };
  const all = (test: (value: unknown) => boolean) => known.every(test);
  if (all((value) => typeof value === "boolean")) return { type: "checkbox" };
  // "007" is a code, not the number 7.
  if (all((value) => typeof value === "number" || (!/^[+-]?0\d/.test(String(value).trim()) && parseNumber(String(value)) !== null))) return { type: "number" };
  if (all((value) => value instanceof Date || parseDate(String(value)) !== null)) return { type: "date" };
  if (all((value) => /^https?:\/\/\S+$/i.test(String(value).trim()))) return { type: "link" };
  return { type: "text" };
}

/** Turns the raw grid of a file into columns and rows. The first filled row names the columns. */
export function importGrid(grid: unknown[][], newId: () => string, unnamed: (index: number) => string): { columns: SheetColumn[]; rows: SheetCells[]; dropped: number } {
  const lines = grid.filter((row) => row.some(filled));
  const [head = [], ...body] = lines;
  const width = Math.min(Math.max(head.length, ...body.map((row) => row.length), 0), MAX_COLUMNS);
  const asText = (value: unknown) => (value instanceof Date ? value.toISOString().slice(0, 10) : value);
  const columns: SheetColumn[] = Array.from({ length: width }, (_, index) => ({
    id: newId(),
    name: (filled(head[index]) ? String(asText(head[index])).trim() : unnamed(index + 1)).slice(0, 80),
    ...guessType(body.map((row) => row[index])),
  }));
  const kept = body.slice(0, MAX_ROWS);
  const rows = kept.map((row) => Object.fromEntries(columns.map((column, index) => [column.id, readCell(column, asText(row[index])) ?? null])));
  return { columns, rows, dropped: body.length - kept.length };
}

/** Text form of a cell, for the clipboard and CSV. */
export function cellText(value: CellValue | undefined): string {
  if (value === null || value === undefined) return "";
  return typeof value === "boolean" ? (value ? "1" : "") : String(value);
}
