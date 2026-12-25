import { z } from "zod";
import { TRACKS } from "@/lib/ops/options";

export const loginSchema = z.object({
  email: z.string().email("Valid email required"),
  password: z.string().min(6, "At least 6 characters"),
});

export const totpLoginSchema = z.object({
  challenge: z.string().min(1).max(200),
  code: z.string().min(5).max(16),
});

export const runbookInputSchema = z.object({
  title: z.string().min(4).max(160),
  slug: z.string().min(3).max(60).optional(),
  summary: z.string().max(400).optional().nullable(),
  body: z.string().max(60000).default(""),
  category: z.string().min(2).max(48).default("Operations"),
  track: z.enum(TRACKS).nullable().optional(),
  tags: z.array(z.string().min(1).max(24)).max(10).default([]),
  status: z.enum(["draft", "published", "deprecated"]).default("draft"),
  estimatedMinutes: z.number().int().min(1).max(600).default(10),
  revisionNote: z.string().max(200).optional(),
});

export const teamInputSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  role: z.enum(["admin", "editor", "operator", "viewer"]).default("viewer"),
  team: z.string().max(80).optional().nullable(),
  password: z.string().min(10, "At least 10 characters").max(200),
  accent: z.enum(["cyan", "violet", "emerald", "amber", "rose"]).optional(),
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
});

export const reminderPatchSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  notes: z.string().max(1000).nullable().optional(),
  dueAt: z.string().datetime({ offset: true }).optional(),
  done: z.boolean().optional(),
  snoozeMinutes: z.number().int().min(1).max(10080).optional(),
});
