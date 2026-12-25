import { z } from "zod";
import { TASK_KINDS, TASK_PRIORITIES, TASK_STATUSES } from "@/lib/ops/options";

const id = z.number().int().positive();
const optionalId = id.nullable().optional();
/** Empty strings from form fields mean "not set". */
const text = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value?.trim() || null));
const instant = z.string().datetime({ offset: true }).transform((value) => new Date(value));
const optionalInstant = instant.nullable().optional();

/* ---------------------------------------------------------------- tasks */

export const taskSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: text(10_000),
  kind: z.enum(TASK_KINDS).default("task"),
  status: z.enum(TASK_STATUSES).default("todo"),
  priority: z.enum(TASK_PRIORITIES).default("p3"),
  assigneeId: optionalId,
  dueAt: optionalInstant,
  externalRef: text(120),
});

/* ----------------------------------------------------------- API tokens */

export const tokenSchema = z.object({
  name: z.string().trim().min(2).max(80),
  readOnly: z.boolean().default(true),
  expiresInDays: z.number().int().min(1).max(730).nullable().default(90),
});
