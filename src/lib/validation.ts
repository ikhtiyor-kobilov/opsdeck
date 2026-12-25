import { z } from "zod";
import { TRACKS } from "@/lib/ops/options";

/** `javascript:` is a valid URL too, so the scheme is checked as well. */
const link = z.string().url().regex(/^https?:\/\//i, "Must be an http(s) link").max(500).optional().nullable().or(z.literal(""));

export const loginSchema = z.object({
  email: z.string().email("Valid email required"),
  password: z.string().min(6, "At least 6 characters"),
});

export const totpLoginSchema = z.object({
  challenge: z.string().min(1).max(200),
  code: z.string().min(5).max(16),
});

export const runbookInputSchema = z.object({
  title: z.string().min(4, "Title must be at least 4 characters").max(160),
  slug: z.string().min(3).max(60).optional(),
  summary: z.string().max(400).optional().nullable(),
  body: z.string().max(60000).default(""),
  category: z.string().min(2).max(48).default("Operations"),
  track: z.enum(TRACKS).nullable().optional(),
  tags: z.array(z.string().min(1).max(24)).max(10).default([]),
  status: z.enum(["draft", "published", "deprecated"]).default("draft"),
  serviceId: z.number().int().positive().nullable().optional(),
  estimatedMinutes: z.number().int().min(1).max(600).default(10),
  revisionNote: z.string().max(200).optional(),
});

export const serviceInputSchema = z.object({
  name: z.string().min(2).max(80),
  slug: z.string().min(2).max(60).optional(),
  description: z.string().max(600).optional().nullable(),
  tier: z.enum(["critical", "high", "medium", "low"]).default("medium"),
  status: z
    .enum(["operational", "degraded", "partial_outage", "major_outage", "maintenance"])
    .default("operational"),
  ownerTeam: z.string().max(80).optional().nullable(),
  channel: z.string().max(120).optional().nullable(),
  repoUrl: link,
  dashboardUrl: link,
  logsUrl: link,
  scheduleId: z.number().int().positive().nullable().optional(),
  /** Services this one cannot work without. */
  dependsOn: z.array(z.number().int().positive()).max(50).optional(),
});

export const incidentInputSchema = z.object({
  title: z.string().min(6, "Give the incident a clear title").max(180),
  summary: z.string().max(2000).optional().nullable(),
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]).default("sev3"),
  status: z.enum(["open", "investigating", "identified", "monitoring", "resolved"]).default("open"),
  serviceId: z.number().int().positive().nullable().optional(),
  commanderId: z.number().int().positive().nullable().optional(),
  runbookId: z.number().int().positive().nullable().optional(),
  impact: z.string().max(600).optional().nullable(),
  detectedAt: z.string().datetime({ offset: true }).optional(),
});

export const incidentPatchSchema = z.object({
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]).optional(),
  status: z.enum(["open", "investigating", "identified", "monitoring", "resolved"]).optional(),
  title: z.string().min(4).max(180).optional(),
  summary: z.string().max(2000).nullable().optional(),
  impact: z.string().max(600).nullable().optional(),
  rootCause: z.string().max(4000).nullable().optional(),
  resolution: z.string().max(4000).nullable().optional(),
  commanderId: z.number().int().positive().nullable().optional(),
  serviceId: z.number().int().positive().nullable().optional(),
  runbookId: z.number().int().positive().nullable().optional(),
  resolvedAt: z.string().datetime({ offset: true }).nullable().optional(),
  detectedAt: z.string().datetime({ offset: true }).optional(),
  duplicateOfId: z.number().int().positive().nullable().optional(),
});

export const incidentLinkSchema = z.object({
  linkedIncidentId: z.number().int().positive(),
});

export const INCIDENT_CORE_FIELDS = [
  "title",
  "severity",
  "serviceId",
  "commanderId",
  "runbookId",
  "detectedAt",
] as const;

export const updateSchema = z.object({
  body: z.string().min(3, "Write a short update").max(4000),
  status: z.enum(["open", "investigating", "identified", "monitoring", "resolved"]).optional(),
});

export const teamInputSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  role: z.enum(["admin", "editor", "operator", "viewer"]).default("viewer"),
  team: z.string().max(80).optional().nullable(),
  password: z.string().min(10, "At least 10 characters").max(200),
  accent: z.enum(["cyan", "violet", "emerald", "amber", "rose"]).default("cyan"),
});

export const teamPatchSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  role: z.enum(["admin", "editor", "operator", "viewer"]).optional(),
  team: z.string().max(80).nullable().optional(),
  active: z.boolean().optional(),
  accent: z.enum(["cyan", "violet", "emerald", "amber", "rose"]).optional(),
  password: z.string().min(10, "At least 10 characters").max(200).optional(),
  // Admin-only escape hatch for a locked-out user (lost device + no
  // recovery codes left): clears totpEnabled/totpSecret/backup codes so
  // they can sign in with just their password, then re-enroll.
  resetTotp: z.boolean().optional(),
});

export const runSchema = z.object({
  runbookId: z.number().int().positive(),
  incidentId: z.number().int().positive().nullable().optional(),
});

export const runPatchSchema = z
  .object({
    stepIndex: z.number().int().min(0).optional(),
    done: z.boolean().optional(),
    status: z.enum(["running", "completed", "aborted"]).optional(),
  })
  .refine(
    (value) =>
      value.status !== undefined ||
      (value.stepIndex !== undefined && value.done !== undefined),
    { message: "Provide either a status change or a step toggle" },
  );

export const reminderSchema = z.object({
  title: z.string().trim().min(3).max(200),
  notes: z.string().max(1000).optional().nullable(),
  dueAt: z.string().datetime({ offset: true }),
  channelId: z.enum(["app", "telegram"]).default("app"),
  incidentId: z.number().int().positive().nullable().optional(),
});

export const reminderPatchSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  notes: z.string().max(1000).nullable().optional(),
  dueAt: z.string().datetime({ offset: true }).optional(),
  done: z.boolean().optional(),
  snoozeMinutes: z.number().int().min(1).max(10080).optional(),
});
