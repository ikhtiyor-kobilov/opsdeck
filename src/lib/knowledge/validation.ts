import { z } from "zod";
import { PAPER_KINDS, VISIBILITIES } from "@/lib/knowledge/options";
import { COLUMN_TYPES, MAX_CELL_LENGTH, MAX_COLUMNS, ROWS_PER_REQUEST } from "@/lib/knowledge/sheets";

const tags = z.array(z.string().trim().min(1).max(24)).max(10);
const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .transform((value) => value?.trim() || null);

const MAX_TEXT = 100_000;

export const noteSchema = z.object({
  // A note may start as nothing but a picture or one line; the title is taken from the text then.
  title: z.string().trim().max(160).default(""),
  body: z.string().max(MAX_TEXT).default(""),
  tags: tags.default([]),
  visibility: z.enum(VISIBILITIES).default("private"),
  pinned: z.boolean().default(false),
});

export const paperSchema = z.object({
  kind: z.enum(PAPER_KINDS).default("guide"),
  title: z.string().trim().min(3).max(160),
  body: z.string().max(MAX_TEXT).default(""),
  folder: optionalText(60).default(null),
  tags: tags.default([]),
  visibility: z.enum(VISIBILITIES).default("team"),
  pinned: z.boolean().default(false),
});

/** The version the writer started from; a different one means somebody saved in between. */
export const baseVersion = z.object({ baseVersion: z.number().int().positive().optional() });

export const columnSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{4,16}$/),
  name: z.string().trim().min(1).max(80),
  type: z.enum(COLUMN_TYPES),
  options: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
});

export const sheetSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: optionalText(400).default(null),
  visibility: z.enum(VISIBILITIES).default("team"),
  columns: z
    .array(columnSchema)
    .max(MAX_COLUMNS)
    .refine((list) => new Set(list.map((column) => column.id)).size === list.length, "Column ids must differ")
    .default([]),
});

const cells = z.record(z.string().max(16), z.union([z.string().max(MAX_CELL_LENGTH), z.number(), z.boolean(), z.null()]));
const rowId = z.number().int().positive();

export const rowsAddSchema = z.object({ rows: z.array(cells).min(1).max(ROWS_PER_REQUEST) });
export const rowsPatchSchema = z.object({ changes: z.array(z.object({ id: rowId, cells })).min(1).max(ROWS_PER_REQUEST) });
export const rowsDeleteSchema = z.object({ ids: z.array(rowId).min(1).max(ROWS_PER_REQUEST) });
