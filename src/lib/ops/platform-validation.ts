import { z } from "zod";
import { DNS_TYPES, targetProblem } from "@/lib/ops/monitor-rules";
import { ASSET_KINDS, ASSET_STATUSES, DEPLOYMENT_STATUSES, ENVIRONMENTS, MONITOR_KINDS, SEVERITIES, SLO_WINDOWS } from "@/lib/ops/options";
import { isValidTimeZone } from "@/lib/time";

const id = z.number().int().positive().max(2_147_483_647);
const optionalId = id.nullable().optional();
const text = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value?.trim() || null));
const instant = z.string().datetime({ offset: true }).transform((value) => new Date(value));
const optionalInstant = instant.nullable().optional();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value), "Must be a date");
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be a time like 09:00");
const name = z.string().trim().min(2).max(100);
const link = z.string().url().regex(/^https?:\/\//i, "Must be an http(s) link").max(500).nullable().optional().or(z.literal("").transform(() => null));
const count = (max: number) => z.number().int().min(0).max(max).nullable().optional();

/* --------------------------------------------------------------- on call */

const layerSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  userIds: z.array(id).min(1, "Add at least one person").max(50),
  startsOn: day,
  handoff: clock,
  shiftDays: z.number().int().min(1).max(28),
  window: z
    .object({ days: z.array(z.number().int().min(1).max(7)).min(1).max(7), from: clock, to: clock })
    .nullable()
    .optional(),
});

export const scheduleSchema = z.object({
  name,
  description: text(500),
  timezone: z.string().max(60).refine(isValidTimeZone, "Unknown time zone"),
  layers: z.array(layerSchema).min(1, "Add at least one rotation").max(6),
});

export const overrideSchema = z.object({ userId: id, startsAt: instant, endsAt: instant, reason: text(200) });

/* ------------------------------------------------------------ monitoring */

const monitorConfig = z.object({
  method: z.enum(["GET", "HEAD"]).optional(),
  expectStatus: z.string().trim().max(60).regex(/^(\d{3}(\s*-\s*\d{3})?(\s*,\s*\d{3}(\s*-\s*\d{3})?)*)?$/, "Must look like 200-399 or 200,204").optional(),
  keyword: z.string().max(200).optional(),
  keywordAbsent: z.boolean().optional(),
  followRedirects: z.boolean().optional(),
  verifyTls: z.boolean().optional(),
  certWarnDays: z.number().int().min(1).max(180).optional(),
  dnsType: z.enum(DNS_TYPES).optional(),
  dnsExpect: z.string().trim().max(250).optional(),
  graceSeconds: z.number().int().min(0).max(604_800).optional(),
});

export const monitorSchema = z.object({
  name,
  kind: z.enum(MONITOR_KINDS),
  target: z.string().trim().max(500).default(""),
  config: monitorConfig.default({}),
  serviceId: optionalId,
  assetId: optionalId,
  severity: z.enum(SEVERITIES).default("critical"),
  // A heartbeat may be as rare as once a month.
  intervalSeconds: z.number().int().min(15).max(2_764_800).default(60),
  timeoutMs: z.number().int().min(1000).max(30_000).default(10_000),
  failuresToAlert: z.number().int().min(1).max(20).default(3),
  active: z.boolean().default(true),
});

/** Rules that span two fields, checked on the finished record so that an edit cannot get around them. */
export function monitorProblem(monitor: { kind: (typeof MONITOR_KINDS)[number]; target: string; intervalSeconds: number; timeoutMs: number }): string | null {
  const problem = targetProblem(monitor.kind, monitor.target);
  if (problem) return problem;
  if (monitor.kind !== "heartbeat" && monitor.timeoutMs >= monitor.intervalSeconds * 1000) return "The timeout has to be shorter than the interval";
  return null;
}

/* ------------------------------------------------------------------- SLO */

export const sloSchema = z.object({
  name,
  description: text(500),
  serviceId: id,
  monitorId: optionalId,
  latencyMs: z.number().int().min(1).max(60_000).nullable().optional(),
  // 100 % leaves no budget at all, so nothing could ever be decided by it.
  target: z.number().min(50).max(99.999),
  windowDays: z.union(SLO_WINDOWS.map((days) => z.literal(days))).default(30),
  alerting: z.boolean().default(true),
});

export const sloEventsSchema = z
  .object({ good: z.number().int().min(0).max(1e12), total: z.number().int().min(1).max(1e12), at: instant.optional() })
  .refine((value) => value.good <= value.total, "good cannot be more than total");

/* ----------------------------------------------------------- deployments */

export const deploymentSchema = z.object({
  /** Slug or id, whichever the pipeline knows. */
  service: z.union([z.string().trim().min(1).max(80), id]),
  environment: z.enum(ENVIRONMENTS).default("production"),
  version: z.string().trim().min(1).max(120),
  status: z.enum(DEPLOYMENT_STATUSES).default("succeeded"),
  externalId: z.string().trim().min(1).max(200).nullable().optional(),
  commitSha: z.string().trim().regex(/^[0-9a-f]{7,64}$/i, "Must be a commit hash").nullable().optional(),
  committedAt: optionalInstant,
  startedAt: optionalInstant,
  finishedAt: optionalInstant,
  unplanned: z.boolean().default(false),
  url: link,
  note: text(1000),
  /** Reference of the approved change, "CHG-1042". */
  change: z.string().trim().max(40).nullable().optional(),
});

export const deploymentPatchSchema = z.object({
  status: z.enum(DEPLOYMENT_STATUSES).optional(),
  unplanned: z.boolean().optional(),
  note: text(1000),
  incidentId: optionalId,
});

/* ------------------------------------------------------------- inventory */

const address = z.string().trim().min(2).max(120).regex(/^[a-z0-9.:/_-]+$/i, "Must be an address");
export const assetSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(ASSET_KINDS).default("server"),
  status: z.enum(ASSET_STATUSES).default("active"),
  environment: z.enum(ENVIRONMENTS).default("production"),
  addresses: z.array(address).max(40).default([]),
  os: text(120),
  cpuCores: count(100_000),
  memoryMb: count(2_000_000_000),
  diskGb: count(2_000_000_000),
  provider: text(80),
  location: text(120),
  serial: text(120),
  ownerTeam: text(80),
  serviceId: optionalId,
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  notes: text(4000),
  supportEndsOn: day.nullable().optional().or(z.literal("").transform(() => null)),
  patchedAt: optionalInstant,
  pendingUpdates: count(100_000),
  rebootRequired: z.boolean().default(false),
});

/* --------------------------------------------------------------- backups */

export const backupSchema = z.object({
  name,
  description: text(1000),
  method: text(80),
  destination: text(200),
  rpoHours: z.number().int().min(1).max(8784).default(24),
  rtoMinutes: z.number().int().min(1).max(100_000).nullable().optional(),
  retentionDays: z.number().int().min(1).max(10_000).nullable().optional(),
  offsite: z.boolean().default(false),
  encrypted: z.boolean().default(false),
  immutable: z.boolean().default(false),
  restoreTestDays: z.number().int().min(1).max(1000).default(90),
  serviceId: optionalId,
  assetId: optionalId,
  runbookId: optionalId,
  severity: z.enum(SEVERITIES).default("critical"),
  active: z.boolean().default(true),
});

export const backupReportSchema = z.object({
  status: z.enum(["success", "failure"]).default("success"),
  sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  durationSeconds: z.number().int().min(0).max(10_000_000).nullable().optional(),
  message: text(1000),
});

export const restoreTestSchema = z.object({ minutes: z.number().int().min(1).max(100_000), at: instant.optional() });

/* ----------------------------------------------------------- postmortems */

const prose = z.string().max(20_000);
export const postmortemSchema = z.object({
  summary: prose.optional(),
  impact: prose.optional(),
  contributingFactors: prose.optional(),
  wentWell: prose.optional(),
  wentWrong: prose.optional(),
  rootCause: z.string().max(4000).optional(),
  resolution: z.string().max(4000).optional(),
  status: z.enum(["draft", "published"]).optional(),
});
