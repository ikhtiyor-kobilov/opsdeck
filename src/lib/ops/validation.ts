import { z } from "zod";
import { parseTarget } from "@/lib/ops/escalation";
import { CHANGE_KINDS, CHANGE_RISKS, INTEGRATION_KINDS, SEVERITIES, TASK_KINDS, TASK_PRIORITIES, TASK_STATUSES } from "@/lib/ops/options";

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

/* --------------------------------------------------------------- alerts */

export const alertCreateSchema = z.object({
  title: z.string().trim().min(4).max(200),
  description: text(2000),
  severity: z.enum(SEVERITIES).default("warning"),
  serviceId: optionalId,
});

export const alertActionSchema = z.object({
  action: z.enum(["ack", "resolve", "escalate", "incident"]),
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]).optional(),
});

export const alertBulkSchema = z.object({ action: z.enum(["ack", "resolve"]), ids: z.array(id).min(1).max(200) });

export const integrationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  kind: z.enum(INTEGRATION_KINDS).default("generic"),
  serviceId: optionalId,
  autoIncident: z.boolean().default(false),
  autoIncidentSeverity: z.enum(["sev1", "sev2", "sev3", "sev4"]).default("sev2"),
  active: z.boolean().default(true),
});

export const policySchema = z.object({
  name: z.string().trim().min(2).max(80),
  serviceId: optionalId,
  minSeverity: z.enum(SEVERITIES).default("warning"),
  active: z.boolean().default(true),
  steps: z
    .array(
      z.object({
        delayMinutes: z.number().int().min(0).max(1440),
        target: z.string().max(80).refine((value) => parseTarget(value) !== null, "Unknown target"),
      }),
    )
    .min(1)
    .max(10),
});

/* ---------------------------------------------------------------- tasks */

export const taskSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: text(10_000),
  kind: z.enum(TASK_KINDS).default("task"),
  status: z.enum(TASK_STATUSES).default("todo"),
  priority: z.enum(TASK_PRIORITIES).default("p3"),
  assigneeId: optionalId,
  dueAt: optionalInstant,
  serviceId: optionalId,
  incidentId: optionalId,
  externalRef: text(120),
});

/* -------------------------------------------------------------- changes */

export const changeSchema = z.object({
  title: z.string().trim().min(4).max(200),
  description: text(4000),
  kind: z.enum(CHANGE_KINDS).default("normal"),
  risk: z.enum(CHANGE_RISKS).default("medium"),
  serviceIds: z.array(id).max(50).default([]),
  plannedStart: instant,
  plannedEnd: instant,
  implementationPlan: text(20000),
  rollbackPlan: text(20000),
  impact: text(2000),
  suppressAlerts: z.boolean().default(true),
  implementerId: optionalId,
});

export const changeActionSchema = z.object({
  action: z.enum(["submit", "approve", "reject", "start", "complete", "fail", "cancel", "reopen"]),
  note: text(2000),
  seen: instant.optional(),
});

/* ----------------------------------------------------------- API tokens */

export const tokenSchema = z.object({
  name: z.string().trim().min(2).max(80),
  readOnly: z.boolean().default(true),
  expiresInDays: z.number().int().min(1).max(730).nullable().default(90),
});
