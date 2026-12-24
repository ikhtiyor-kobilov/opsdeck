import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { sheetRows, sheets } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { canChange, canControl, canSee } from "@/lib/knowledge/access";
import { getSheet, listSheetRows } from "@/lib/knowledge/queries";
import { readCell, type SheetCells } from "@/lib/knowledge/sheets";
import { sheetSchema } from "@/lib/knowledge/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user, params }) => {
  const sheet = await getSheet(idParam(params));
  if (!sheet || !canSee(sheet, user)) return apiError("Table not found", 404);
  return json({ sheet, rows: await listSheetRows(sheet.id) });
});

export const PATCH = withPermission("sheet:write", async ({ user, request, params }) => {
  const id = idParam(params);
  const input = await readBody(request, editOf(sheetSchema));
  const current = await getSheet(id);
  if (!current || !canSee(current, user)) return apiError("Table not found", 404);
  if (!canChange(current, user, "sheet:write")) return apiError("Insufficient permissions", 403);
  if (input.visibility && input.visibility !== current.visibility && !canControl(current, user)) return apiError("Only the owner can change who sees this", 403);

  const sheet = await db.transaction(async (tx) => {
    const [updated] = await tx.update(sheets).set({ ...input, updatedAt: new Date() }).where(eq(sheets.id, id)).returning();
    if (input.columns) {
      const gone = current.columns.filter((old) => !input.columns!.some((column) => column.id === old.id)).map((column) => column.id);
      if (gone.length > 0) await tx.update(sheetRows).set({ cells: sql`${sheetRows.cells} - ${sql.param(gone)}::text[]` }).where(eq(sheetRows.sheetId, id));
      // A column that changed its type keeps the values that still make sense and loses the rest.
      const retyped = input.columns.filter((column) => current.columns.some((old) => old.id === column.id && (old.type !== column.type || String(old.options) !== String(column.options))));
      if (retyped.length > 0) {
        for (const row of await tx.select({ id: sheetRows.id, cells: sheetRows.cells }).from(sheetRows).where(eq(sheetRows.sheetId, id))) {
          const next: SheetCells = {};
          for (const column of retyped) {
            const before = row.cells[column.id] ?? null;
            const after = readCell(column, before) ?? null;
            if (after !== before) next[column.id] = after;
          }
          if (Object.keys(next).length > 0) await tx.update(sheetRows).set({ cells: { ...row.cells, ...next } }).where(eq(sheetRows.id, row.id));
        }
      }
    }
    return updated!;
  });
  return json({ sheet });
});

export const DELETE = withAuth(async ({ user, params }) => {
  const id = idParam(params);
  const current = await getSheet(id);
  if (!current || !canSee(current, user)) return apiError("Table not found", 404);
  if (!canControl(current, user)) return apiError("Only the owner or an editor can delete this", 403);
  await db.delete(sheets).where(eq(sheets.id, id));
  if (current.visibility === "team") await audit(user, "deleted", "sheet", id, `deleted table “${current.title}”`);
  return json({ ok: true });
});
