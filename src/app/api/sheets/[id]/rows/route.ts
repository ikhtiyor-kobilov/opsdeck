import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { sheetRows, sheets, type Sheet } from "@/db/schema";
import { apiError, HttpError, idParam, json, readBody, withPermission, type ApiContext } from "@/lib/api";
import { canChange, canSee } from "@/lib/knowledge/access";
import { getSheet } from "@/lib/knowledge/queries";
import { MAX_ROWS, readCells, type SheetCells } from "@/lib/knowledge/sheets";
import { rowsAddSchema, rowsDeleteSchema, rowsPatchSchema } from "@/lib/knowledge/validation";

export const dynamic = "force-dynamic";

// 250 rows of long cells; the per-cell limit still applies.
const ROWS_BODY_LIMIT = 8_000_000;

async function writable({ user, params }: ApiContext): Promise<Sheet> {
  const sheet = await getSheet(idParam(params));
  if (!sheet || !canSee(sheet, user)) throw new HttpError("Table not found", 404);
  if (!canChange(sheet, user, "sheet:write")) throw new HttpError("Insufficient permissions", 403);
  return sheet;
}

function checked(sheet: Sheet, input: Record<string, unknown>): SheetCells {
  const { cells, bad } = readCells(sheet.columns, input);
  if (bad !== null) throw new HttpError(`This value does not fit the column “${bad}”`, 422);
  return cells;
}

/** The time of the change goes back to the writer, who can tell by it whether a page is older than their own edit. */
async function touch(sheetId: number): Promise<Date> {
  const updatedAt = new Date();
  await db.update(sheets).set({ updatedAt }).where(eq(sheets.id, sheetId));
  return updatedAt;
}

export const POST = withPermission("sheet:write", async (ctx) => {
  const sheet = await writable(ctx);
  const { rows } = await readBody(ctx.request, rowsAddSchema, ROWS_BODY_LIMIT);
  const [{ count } = { count: 0 }] = await db.select({ count: sql<number>`count(*)::int` }).from(sheetRows).where(eq(sheetRows.sheetId, sheet.id));
  if (count + rows.length > MAX_ROWS) return apiError(`A table holds at most ${MAX_ROWS} rows`, 422);
  const added = await db
    .insert(sheetRows)
    .values(rows.map((row) => ({ sheetId: sheet.id, cells: checked(sheet, row), updatedByName: ctx.user.name })))
    .returning({ id: sheetRows.id, cells: sheetRows.cells });
  return json({ rows: added.sort((a, b) => a.id - b.id), updatedAt: await touch(sheet.id) }, 201);
});

/** Only the cells that changed are sent and merged, so two people can fill in one row together. */
export const PATCH = withPermission("sheet:write", async (ctx) => {
  const sheet = await writable(ctx);
  const { changes } = await readBody(ctx.request, rowsPatchSchema, ROWS_BODY_LIMIT);
  const ready = changes.map(({ id, cells }) => ({ id, cells: checked(sheet, cells) }));
  await db.transaction(async (tx) => {
    for (const { id, cells } of ready) {
      const [row] = await tx
        .update(sheetRows)
        .set({ cells: sql`${sheetRows.cells} || ${JSON.stringify(cells)}::jsonb`, updatedByName: ctx.user.name, updatedAt: new Date() })
        .where(and(eq(sheetRows.id, id), eq(sheetRows.sheetId, sheet.id)))
        .returning({ id: sheetRows.id });
      if (!row) throw new HttpError("Row not found", 404);
    }
  });
  return json({ ok: true, updatedAt: await touch(sheet.id) });
});

export const DELETE = withPermission("sheet:write", async (ctx) => {
  const sheet = await writable(ctx);
  const { ids } = await readBody(ctx.request, rowsDeleteSchema);
  const gone = await db.delete(sheetRows).where(and(eq(sheetRows.sheetId, sheet.id), inArray(sheetRows.id, ids))).returning({ id: sheetRows.id });
  return json({ deleted: gone.length, updatedAt: await touch(sheet.id) });
});
