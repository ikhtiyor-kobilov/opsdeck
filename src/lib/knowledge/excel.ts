"use client";

import { csvCell, csvFile } from "@/lib/csv";
import { cellText, guessDelimiter, parseDelimited, type SheetCells, type SheetColumn } from "@/lib/knowledge/sheets";

/**
 * Excel files are read and written in the browser. A file from outside never
 * reaches a parser on the server, and the libraries load only when used. The
 * single-threaded builds need no blob workers, which our CSP does not allow.
 */

/** The first sheet of an .xlsx, or a .csv, as raw values. */
export async function readSpreadsheet(file: File): Promise<unknown[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/universal-single-thread");
    return (await readSheet(file)) as unknown[][];
  }
  const bytes = await file.arrayBuffer();
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Older Excel saves CSV in the Windows code page.
    text = new TextDecoder("windows-1251").decode(bytes);
  }
  return parseDelimited(text, guessDelimiter(text));
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fileName = (title: string) => title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "table";

/** Files are stored under a path; outside the console only the full address opens them. */
const outside = (column: SheetColumn, value: string) => (column.type === "image" && value ? `${window.location.origin}${value}` : value);

export async function saveXlsx(title: string, columns: SheetColumn[], rows: SheetCells[]) {
  const { default: writeExcelFile } = await import("write-excel-file/universal-single-thread");
  const head = columns.map((column) => ({ value: column.name, fontWeight: "bold" as const }));
  const body = rows.map((row) =>
    columns.map((column) => {
      const value = row[column.id] ?? null;
      if (value === null) return null;
      if (column.type === "number") return { type: Number, value: Number(value) };
      if (column.type === "checkbox") return { type: Boolean, value: Boolean(value) };
      if (column.type === "date") return { type: Date, value: new Date(`${String(value)}T00:00:00Z`), format: "dd.mm.yyyy" };
      return { type: String, value: outside(column, cellText(value)) };
    }),
  );
  const blob = await writeExcelFile([head, ...body], { columns: columns.map((column) => ({ width: column.type === "text" ? 32 : 18 })), stickyRowsCount: 1 }).toBlob();
  download(blob, `${fileName(title)}.xlsx`);
}

export function saveCsv(title: string, columns: SheetColumn[], rows: SheetCells[]) {
  const lines = [columns.map((column) => csvCell(column.name)), ...rows.map((row) => columns.map((column) => (typeof row[column.id] === "string" ? csvCell(outside(column, String(row[column.id]))) : cellText(row[column.id]))))];
  download(new Blob([csvFile(lines.map((line) => line.join(",")))], { type: "text/csv" }), `${fileName(title)}.csv`);
}
