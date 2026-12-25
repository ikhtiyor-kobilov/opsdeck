import { sql } from "drizzle-orm";
import type { SheetCells, SheetColumn } from "@/lib/knowledge/sheets";
import type { DocumentKind, Visibility } from "@/lib/knowledge/options";
import type { AssetKind, AssetStatus, BackupHealth, DeploymentStatus, Environment, MonitorKind, MonitorState, Track } from "@/lib/ops/options";
import type { MonitorConfig } from "@/lib/ops/monitor-rules";
import type { ScheduleLayer } from "@/lib/ops/oncall";
import type { Preferences } from "@/lib/preferences";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** Raw bytes. Base64 in a text column would take a third more space. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/* ------------------------------------------------------------------ enums */

// `operator` = engineer: runs runbooks, works alerts, tasks and changes
// without curating the knowledge base or access control.
export const userRoleEnum = pgEnum("user_role", ["admin", "editor", "operator", "viewer"]);

export const alertStatusEnum = pgEnum("alert_status", [
  "firing",
  "acknowledged",
  "resolved",
  "suppressed",
]);

export const alertSeverityEnum = pgEnum("alert_severity", ["critical", "warning", "info"]);

export const changeStatusEnum = pgEnum("change_status", [
  "draft",
  "pending_approval",
  "approved",
  "rejected",
  "in_progress",
  "completed",
  "failed",
  "cancelled",
]);

export const changeRiskEnum = pgEnum("change_risk", ["low", "medium", "high"]);

export const changeTypeEnum = pgEnum("change_type", ["standard", "normal", "emergency"]);

export const taskStatusEnum = pgEnum("task_status", ["todo", "in_progress", "blocked", "done"]);

export const serviceTierEnum = pgEnum("service_tier", [
  "critical",
  "high",
  "medium",
  "low",
]);

export const serviceStatusEnum = pgEnum("service_status", [
  "operational",
  "degraded",
  "partial_outage",
  "major_outage",
  "maintenance",
]);

export const runbookStatusEnum = pgEnum("runbook_status", [
  "draft",
  "published",
  "deprecated",
]);

export const incidentSeverityEnum = pgEnum("incident_severity", [
  "sev1",
  "sev2",
  "sev3",
  "sev4",
]);

export const incidentStatusEnum = pgEnum("incident_status", [
  "open",
  "investigating",
  "identified",
  "monitoring",
  "resolved",
]);

export const runStatusEnum = pgEnum("run_status", [
  "running",
  "completed",
  "aborted",
]);

/* ------------------------------------------------------------------ users */

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: userRoleEnum("role").notNull().default("viewer"),
    team: text("team"),
    timezone: text("timezone").notNull().default("UTC"),
    locale: text("locale").notNull().default("uz"),
    accent: text("accent").notNull().default("cyan"),
    telegramChatId: text("telegram_chat_id"),
    telegramEnabled: boolean("telegram_enabled").notNull().default(false),
    // Read through `readPreferences`, which fills in whatever is missing.
    preferences: jsonb("preferences").$type<Partial<Preferences>>().notNull().default({}),
    passwordHash: text("password_hash").notNull(),
    // Set whenever somebody else chose the password. Until it is changed the
    // account can do nothing but change it.
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    active: boolean("active").notNull().default(true),
    // TOTP (RFC 6238) two-factor auth. `totpSecret` is written as soon as the
    // user opens the setup screen but `totpEnabled` only flips to true after
    // they prove possession with a valid code — see src/lib/totp.ts.
    totpSecret: text("totp_secret"),
    totpEnabled: boolean("totp_enabled").notNull().default(false),
    // One-time recovery codes, each stored as a sha256 hash (never plaintext).
    // Consumed and removed from the array on use.
    totpBackupCodes: jsonb("totp_backup_codes").$type<string[]>().default([]),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("users_email_key").on(table.email)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userAgent: text("user_agent"),
    ip: text("ip"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // Sliding idle timeout: refreshed (throttled) on authenticated requests.
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

/**
 * Personal API tokens for scripts, CI and chatbots. Only the sha256 hash is
 * stored; the plaintext (`odk_…`) is shown exactly once at creation. A token
 * acts as its owner (same role), optionally restricted to read-only methods.
 */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    tokenHash: text("token_hash").notNull(),
    readOnly: boolean("read_only").notNull().default(false),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("api_tokens_hash_key").on(table.tokenHash),
    index("api_tokens_user_idx").on(table.userId),
  ],
);

/**
 * Password accepted, second factor still pending. Stored in Postgres (hashed)
 * so the two login steps may be served by different replicas.
 */
export const loginChallenges = pgTable(
  "login_challenges",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("login_challenges_expires_idx").on(table.expiresAt)],
);

/** Fixed-window counters shared by every replica. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(1),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

/* -------------------------------------------------------------- services */

export const services = pgTable(
  "services",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    tier: serviceTierEnum("tier").notNull().default("medium"),
    status: serviceStatusEnum("status").notNull().default("operational"),
    ownerTeam: text("owner_team"),
    // The column kept its first name, so a rollback needs no migration.
    channel: text("on_call_channel"),
    repoUrl: text("repo_url"),
    dashboardUrl: text("dashboard_url"),
    logsUrl: text("logs_url"),
    // Who is paged for it when no escalation policy says otherwise.
    scheduleId: integer("schedule_id").references((): AnyPgColumn => onCallSchedules.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("services_slug_key").on(table.slug)],
);

/* -------------------------------------------------------------- runbooks */

export const runbooks = pgTable(
  "runbooks",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    body: text("body").notNull().default(""),
    category: text("category").notNull().default("Operations"),
    // Whose work this is: "devops" | "sre" | "sysadmin". Null = everybody's.
    track: text("track").$type<Track>(),
    tags: text("tags").array().notNull().default([]),
    status: runbookStatusEnum("status").notNull().default("draft"),
    serviceId: integer("service_id").references(() => services.id, {
      onDelete: "set null",
    }),
    authorId: integer("author_id").references(() => users.id, {
      onDelete: "set null",
    }),
    version: integer("version").notNull().default(1),
    estimatedMinutes: integer("estimated_minutes").notNull().default(10),
    runCount: integer("run_count").notNull().default(0),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("runbooks_slug_key").on(table.slug),
    index("runbooks_service_idx").on(table.serviceId),
    index("runbooks_track_idx").on(table.track),
  ],
);

export const runbookRevisions = pgTable(
  "runbook_revisions",
  {
    id: serial("id").primaryKey(),
    runbookId: integer("runbook_id")
      .notNull()
      .references(() => runbooks.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    body: text("body").notNull(),
    note: text("note"),
    editorId: integer("editor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    editorName: text("editor_name"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("revisions_runbook_idx").on(table.runbookId)],
);

export type RunStep = { text: string; done: boolean; doneAt: string | null; doneBy?: string | null };

export const runs = pgTable(
  "runs",
  {
    id: serial("id").primaryKey(),
    runbookId: integer("runbook_id")
      .notNull()
      .references(() => runbooks.id, { onDelete: "cascade" }),
    incidentId: integer("incident_id"),
    startedById: integer("started_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    startedByName: text("started_by_name"),
    status: runStatusEnum("status").notNull().default("running"),
    steps: jsonb("steps").$type<RunStep[]>().notNull().default([]),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [index("runs_runbook_idx").on(table.runbookId)],
);

/* ------------------------------------------------------------- incidents */

export const incidents = pgTable(
  "incidents",
  {
    id: serial("id").primaryKey(),
    ref: text("ref").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    severity: incidentSeverityEnum("severity").notNull().default("sev3"),
    status: incidentStatusEnum("status").notNull().default("open"),
    serviceId: integer("service_id").references(() => services.id, {
      onDelete: "set null",
    }),
    commanderId: integer("commander_id").references(() => users.id, {
      onDelete: "set null",
    }),
    runbookId: integer("runbook_id").references(() => runbooks.id, {
      onDelete: "set null",
    }),
    duplicateOfId: integer("duplicate_of_id").references((): AnyPgColumn => incidents.id, {
      onDelete: "set null",
    }),
    impact: text("impact"),
    rootCause: text("root_cause"),
    resolution: text("resolution"),
    detectedAt: timestamp("detected_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("incidents_ref_key").on(table.ref),
    index("incidents_status_idx").on(table.status),
  ],
);

export const incidentUpdates = pgTable(
  "incident_updates",
  {
    id: serial("id").primaryKey(),
    incidentId: integer("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    authorId: integer("author_id").references(() => users.id, {
      onDelete: "set null",
    }),
    authorName: text("author_name"),
    status: incidentStatusEnum("status"),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("updates_incident_idx").on(table.incidentId)],
);

export const incidentAttachments = pgTable(
  "incident_attachments",
  {
    id: serial("id").primaryKey(),
    incidentId: integer("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    authorId: integer("author_id").references(() => users.id, {
      onDelete: "set null",
    }),
    authorName: text("author_name"),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    dataBase64: text("data_base64").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("incident_attachments_incident_idx").on(table.incidentId)],
);

export const incidentLinks = pgTable(
  "incident_links",
  {
    id: serial("id").primaryKey(),
    incidentId: integer("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    linkedIncidentId: integer("linked_incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("incident_links_pair_key").on(table.incidentId, table.linkedIncidentId),
    index("incident_links_incident_idx").on(table.incidentId),
  ],
);

/* ------------------------------------------------------------------ RBAC */

export const roles = pgTable(
  "roles",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    isSystem: boolean("is_system").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("roles_key_key").on(table.key)],
);

export const permissions = pgTable(
  "permissions",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull(),
    category: text("category").notNull().default("general"),
    description: text("description"),
  },
  (table) => [uniqueIndex("permissions_key_key").on(table.key)],
);

export const rolePermissions = pgTable(
  "role_permissions",
  {
    id: serial("id").primaryKey(),
    roleKey: text("role_key").notNull(),
    permissionKey: text("permission_key").notNull(),
  },
  (table) => [uniqueIndex("role_permissions_key").on(table.roleKey, table.permissionKey)],
);

/* ---------------------------------------------------- settings (kv store) */

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------------------------------------------------------- notifications */

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("info"),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    icon: text("icon"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("notifications_user_idx").on(table.userId, table.readAt)],
);

/* -------------------------------------------------------------- reminders */

export const reminders = pgTable(
  "reminders",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    notes: text("notes"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    incidentId: integer("incident_id").references(() => incidents.id, { onDelete: "cascade" }),
    channelId: text("channel_id").notNull().default("app"),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("reminders_due_idx").on(table.dueAt, table.notifiedAt)],
);

/* -------------------------------------------------------------- webhooks */

export const webhooks = pgTable(
  "webhooks",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    url: text("url").notNull(),
    secret: text("secret").notNull(),
    events: text("events").array().notNull().default([]),
    active: boolean("active").notNull().default(true),
    lastStatus: integer("last_status"),
    lastError: text("last_error"),
    lastDeliveryAt: timestamp("last_delivery_at", { withTimezone: true }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("webhooks_active_idx").on(table.active)],
);

/* --------------------------------------------------- changes / maintenance */

export const changes = pgTable(
  "changes",
  {
    id: serial("id").primaryKey(),
    ref: text("ref").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    kind: changeTypeEnum("kind").notNull().default("normal"),
    risk: changeRiskEnum("risk").notNull().default("medium"),
    status: changeStatusEnum("status").notNull().default("draft"),
    serviceIds: integer("service_ids").array().notNull().default([]),
    plannedStart: timestamp("planned_start", { withTimezone: true }).notNull(),
    plannedEnd: timestamp("planned_end", { withTimezone: true }).notNull(),
    actualStart: timestamp("actual_start", { withTimezone: true }),
    actualEnd: timestamp("actual_end", { withTimezone: true }),
    implementationPlan: text("implementation_plan"),
    rollbackPlan: text("rollback_plan"),
    impact: text("impact"),
    // While the window is open, alerts for the listed services are recorded
    // as `suppressed` instead of paging anyone.
    suppressAlerts: boolean("suppress_alerts").notNull().default(true),
    requesterId: integer("requester_id").references(() => users.id, { onDelete: "set null" }),
    requesterName: text("requester_name"),
    /** Everybody who has edited it, the latest last. None of them approves it. */
    editorIds: integer("editor_ids").array().notNull().default([]),
    implementerId: integer("implementer_id").references(() => users.id, { onDelete: "set null" }),
    approverId: integer("approver_id").references(() => users.id, { onDelete: "set null" }),
    approverName: text("approver_name"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    outcomeNote: text("outcome_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("changes_ref_key").on(table.ref),
    index("changes_window_idx").on(table.plannedStart, table.plannedEnd),
    index("changes_status_idx").on(table.status),
  ],
);

/* ------------------------------------------------------- alerts & paging */

export const alertIntegrations = pgTable(
  "alert_integrations",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("generic"),
    tokenPrefix: text("token_prefix").notNull(),
    tokenHash: text("token_hash").notNull(),
    serviceId: integer("service_id").references(() => services.id, { onDelete: "set null" }),
    autoIncident: boolean("auto_incident").notNull().default(false),
    autoIncidentSeverity: incidentSeverityEnum("auto_incident_severity").notNull().default("sev2"),
    active: boolean("active").notNull().default(true),
    lastReceivedAt: timestamp("last_received_at", { withTimezone: true }),
    receivedCount: integer("received_count").notNull().default(0),
    createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("alert_integrations_token_key").on(table.tokenHash)],
);

export const alerts = pgTable(
  "alerts",
  {
    id: serial("id").primaryKey(),
    integrationId: integer("integration_id").references(() => alertIntegrations.id, {
      onDelete: "set null",
    }),
    source: text("source").notNull(),
    fingerprint: text("fingerprint").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    severity: alertSeverityEnum("severity").notNull().default("warning"),
    status: alertStatusEnum("status").notNull().default("firing"),
    labels: jsonb("labels").$type<Record<string, string>>().notNull().default({}),
    serviceId: integer("service_id").references(() => services.id, { onDelete: "set null" }),
    incidentId: integer("incident_id").references(() => incidents.id, { onDelete: "set null" }),
    changeId: integer("change_id").references(() => changes.id, { onDelete: "set null" }),
    occurrences: integer("occurrences").notNull().default(1),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    lastReceivedAt: timestamp("last_received_at", { withTimezone: true }).notNull().defaultNow(),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    acknowledgedById: integer("acknowledged_by_id").references(() => users.id, { onDelete: "set null" }),
    acknowledgedByName: text("acknowledged_by_name"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    // Paging clock. Differs from startsAt when the source back-dates an alert
    // or a maintenance window ends while the alert is still firing.
    firingSince: timestamp("firing_since", { withTimezone: true }).notNull().defaultNow(),
    escalationLevel: integer("escalation_level").notNull().default(0),
    lastEscalatedAt: timestamp("last_escalated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Dedup: at most one live (unresolved) alert per fingerprint. Repeat
    // deliveries bump `occurrences` instead of creating noise.
    uniqueIndex("alerts_live_fingerprint_key")
      .on(table.fingerprint)
      .where(sql`status <> 'resolved'`),
    index("alerts_status_idx").on(table.status),
    index("alerts_created_idx").on(table.createdAt),
    index("alerts_incident_idx").on(table.incidentId),
    index("alerts_service_idx").on(table.serviceId),
  ],
);

export type EscalationStep = {
  /** Minutes after the alert started (unacknowledged) before this step fires. */
  delayMinutes: number;
  /** "role:<role>" | "user:<id>" | "schedule:<id>" | "channel" */
  target: string;
};

export const escalationPolicies = pgTable(
  "escalation_policies",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    // null = workspace default policy for alerts without a service match
    serviceId: integer("service_id").references(() => services.id, { onDelete: "cascade" }),
    steps: jsonb("steps").$type<EscalationStep[]>().notNull().default([]),
    minSeverity: alertSeverityEnum("min_severity").notNull().default("warning"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("escalation_service_idx").on(table.serviceId)],
);

/* ---------------------------------------------------------------- tasks */

export const tasks = pgTable(
  "tasks",
  {
    id: serial("id").primaryKey(),
    ref: text("ref").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    kind: text("kind").notNull().default("task"),
    status: taskStatusEnum("status").notNull().default("todo"),
    priority: text("priority").notNull().default("p3"),
    assigneeId: integer("assignee_id").references(() => users.id, { onDelete: "set null" }),
    dueAt: timestamp("due_at", { withTimezone: true }),
    serviceId: integer("service_id").references(() => services.id, { onDelete: "set null" }),
    incidentId: integer("incident_id").references(() => incidents.id, { onDelete: "set null" }),
    externalRef: text("external_ref"),
    createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdByName: text("created_by_name"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // Set once the assignee has been told that the task is overdue.
    dueNotifiedAt: timestamp("due_notified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("tasks_ref_key").on(table.ref),
    index("tasks_status_idx").on(table.status),
    index("tasks_assignee_idx").on(table.assigneeId),
  ],
);

/* ------------------------------------------------------ notes & documents */

/**
 * Notes and documents are the same thing to the database: a Markdown text with
 * an owner. `kind` decides which section shows it: "note" belongs to Notes,
 * every other kind to Documents.
 */
export const documents = pgTable(
  "documents",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").$type<DocumentKind>().notNull().default("note"),
    title: text("title").notNull().default(""),
    body: text("body").notNull().default(""),
    folder: text("folder"),
    tags: text("tags").array().notNull().default([]),
    // "private" = the owner only, "team" = everybody who may open the section.
    visibility: text("visibility").$type<Visibility>().notNull().default("private"),
    pinned: boolean("pinned").notNull().default(false),
    version: integer("version").notNull().default(1),
    ownerId: integer("owner_id").references(() => users.id, { onDelete: "set null" }),
    ownerName: text("owner_name"),
    updatedByName: text("updated_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("documents_kind_idx").on(table.kind, table.updatedAt), index("documents_owner_idx").on(table.ownerId)],
);

/** Earlier texts of a document. Notes save themselves while typing, so they keep none. */
export const documentRevisions = pgTable(
  "document_revisions",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    editorName: text("editor_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("document_revisions_key").on(table.documentId, table.version)],
);

/* ---------------------------------------------------------------- tables */

export const sheets = pgTable(
  "sheets",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    columns: jsonb("columns").$type<SheetColumn[]>().notNull().default([]),
    visibility: text("visibility").$type<Visibility>().notNull().default("team"),
    ownerId: integer("owner_id").references(() => users.id, { onDelete: "set null" }),
    ownerName: text("owner_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sheets_updated_idx").on(table.updatedAt)],
);

export const sheetRows = pgTable(
  "sheet_rows",
  {
    id: serial("id").primaryKey(),
    sheetId: integer("sheet_id")
      .notNull()
      .references(() => sheets.id, { onDelete: "cascade" }),
    // Keyed by column id, so renaming or moving a column touches no row.
    cells: jsonb("cells").$type<SheetCells>().notNull().default({}),
    updatedByName: text("updated_by_name"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sheet_rows_sheet_idx").on(table.sheetId, table.id)],
);

/* ----------------------------------------------------------------- files */

export const files = pgTable(
  "files",
  {
    id: serial("id").primaryKey(),
    // The address of the file. Random, because a picture pasted into a private
    // note must not be reachable by counting up.
    key: text("key").notNull(),
    name: text("name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    // Listed in the Files section. Pictures pasted into a text are not.
    listed: boolean("listed").notNull().default(false),
    ownerId: integer("owner_id").references(() => users.id, { onDelete: "set null" }),
    ownerName: text("owner_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("files_key_key").on(table.key), index("files_created_idx").on(table.createdAt)],
);

/* --------------------------------------------------------------- activity */

export const activityLog = pgTable(
  "activity_log",
  {
    id: serial("id").primaryKey(),
    actorId: integer("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorName: text("actor_name"),
    verb: text("verb").notNull(),
    entity: text("entity").notNull(),
    entityId: integer("entity_id"),
    summary: text("summary").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("activity_created_idx").on(table.createdAt)],
);

/* ---------------------------------------------------- service catalogue */

/** `serviceId` cannot work without `dependsOnId`. */
export const serviceDependencies = pgTable(
  "service_dependencies",
  {
    serviceId: integer("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
    dependsOnId: integer("depends_on_id").notNull().references(() => services.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.serviceId, table.dependsOnId] }), index("service_dependencies_reverse_idx").on(table.dependsOnId)],
);

/* --------------------------------------------------------------- on call */

export const onCallSchedules = pgTable("on_call_schedules", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  // Shifts change hands at a wall-clock time, so the zone is part of the schedule.
  timezone: text("timezone").notNull(),
  // The later a layer stands in the list, the more it weighs.
  layers: jsonb("layers").$type<ScheduleLayer[]>().notNull().default([]),
  // Whom the last hand-off message went to. Doubles as the claim of the sweep.
  currentUserId: integer("current_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const onCallOverrides = pgTable(
  "on_call_overrides",
  {
    id: serial("id").primaryKey(),
    scheduleId: integer("schedule_id").notNull().references(() => onCallSchedules.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    reason: text("reason"),
    createdByName: text("created_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("on_call_overrides_schedule_idx").on(table.scheduleId, table.endsAt)],
);

/* ------------------------------------------------------------- inventory */

export const assets = pgTable(
  "assets",
  {
    id: serial("id").primaryKey(),
    // The name scripts report under, usually the hostname.
    name: text("name").notNull(),
    kind: text("kind").$type<AssetKind>().notNull().default("server"),
    status: text("status").$type<AssetStatus>().notNull().default("active"),
    environment: text("environment").$type<Environment>().notNull().default("production"),
    addresses: text("addresses").array().notNull().default([]),
    os: text("os"),
    cpuCores: integer("cpu_cores"),
    memoryMb: integer("memory_mb"),
    diskGb: integer("disk_gb"),
    provider: text("provider"),
    location: text("location"),
    serial: text("serial_number"),
    ownerTeam: text("owner_team"),
    serviceId: integer("service_id").references(() => services.id, { onDelete: "set null" }),
    tags: text("tags").array().notNull().default([]),
    notes: text("notes"),
    /** End of security updates for the system, end of warranty or of a licence. */
    supportEndsOn: date("support_ends_on", { mode: "string" }),
    patchedAt: timestamp("patched_at", { withTimezone: true }),
    pendingUpdates: integer("pending_updates"),
    rebootRequired: boolean("reboot_required").notNull().default(false),
    // Set by the reporting script only; null for what is entered by hand.
    reportedAt: timestamp("reported_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("assets_name_key").on(sql`lower(${table.name})`), index("assets_service_idx").on(table.serviceId)],
);

/* ------------------------------------------------------------ monitoring */

export const monitors = pgTable(
  "monitors",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    kind: text("kind").$type<MonitorKind>().notNull(),
    /** URL, host:port or host name. Empty for a heartbeat, which calls us. */
    target: text("target").notNull().default(""),
    config: jsonb("config").$type<MonitorConfig>().notNull().default({}),
    serviceId: integer("service_id").references(() => services.id, { onDelete: "set null" }),
    assetId: integer("asset_id").references(() => assets.id, { onDelete: "set null" }),
    severity: alertSeverityEnum("severity").notNull().default("critical"),
    intervalSeconds: integer("interval_seconds").notNull().default(60),
    timeoutMs: integer("timeout_ms").notNull().default(10_000),
    // One lost packet is not an outage: the state changes after this many results in a row.
    failuresToAlert: integer("failures_to_alert").notNull().default(3),
    active: boolean("active").notNull().default(true),
    state: text("state").$type<MonitorState>().notNull().default("pending"),
    streak: integer("streak").notNull().default(0),
    stateSince: timestamp("state_since", { withTimezone: true }).notNull().defaultNow(),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
    lastCheckAt: timestamp("last_check_at", { withTimezone: true }),
    lastError: text("last_error"),
    lastLatencyMs: integer("last_latency_ms"),
    certExpiresAt: timestamp("cert_expires_at", { withTimezone: true }),
    certIssuer: text("cert_issuer"),
    /** sha256 of the secret in the heartbeat address. */
    heartbeatHash: text("heartbeat_hash"),
    createdByName: text("created_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("monitors_due_idx").on(table.nextCheckAt).where(sql`active`),
    index("monitors_service_idx").on(table.serviceId),
    uniqueIndex("monitors_heartbeat_key").on(table.heartbeatHash),
  ],
);

/** Single results, kept for two weeks. */
export const monitorChecks = pgTable(
  "monitor_checks",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    monitorId: integer("monitor_id").notNull().references(() => monitors.id, { onDelete: "cascade" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    ok: boolean("ok").notNull(),
    latencyMs: integer("latency_ms"),
    detail: text("detail"),
  },
  (table) => [index("monitor_checks_recent_idx").on(table.monitorId, table.at), index("monitor_checks_at_idx").using("brin", table.at)],
);

/** Hourly sums. Uptime over months reads these instead of every single result. */
export const monitorHours = pgTable(
  "monitor_hours",
  {
    monitorId: integer("monitor_id").notNull().references(() => monitors.id, { onDelete: "cascade" }),
    hour: timestamp("hour", { withTimezone: true }).notNull(),
    total: integer("total").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    latencySum: bigint("latency_sum", { mode: "number" }).notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.monitorId, table.hour] })],
);

/* ------------------------------------------------------------------- SLO */

export const slos = pgTable(
  "slos",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    serviceId: integer("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
    /** Counted from this monitor; null when the numbers are pushed through the API. */
    monitorId: integer("monitor_id").references(() => monitors.id, { onDelete: "set null" }),
    /** With a limit, an answer slower than this counts as bad too. */
    latencyMs: integer("latency_ms"),
    /** Percent, for example 99.9. */
    target: real("target").notNull(),
    windowDays: integer("window_days").notNull().default(30),
    alerting: boolean("alerting").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("slos_service_idx").on(table.serviceId), index("slos_monitor_idx").on(table.monitorId)],
);

/** Good and total events per minute, folded into hours once the short alert windows no longer need them. */
export const sloBuckets = pgTable(
  "slo_buckets",
  {
    sloId: integer("slo_id").notNull().references(() => slos.id, { onDelete: "cascade" }),
    at: timestamp("at", { withTimezone: true }).notNull(),
    good: bigint("good", { mode: "number" }).notNull().default(0),
    total: bigint("total", { mode: "number" }).notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.sloId, table.at] })],
);

/* ----------------------------------------------------------- deployments */

export const deployments = pgTable(
  "deployments",
  {
    id: serial("id").primaryKey(),
    serviceId: integer("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
    environment: text("environment").$type<Environment>().notNull().default("production"),
    version: text("version").notNull(),
    status: text("status").$type<DeploymentStatus>().notNull().default("succeeded"),
    /** Key of the pipeline run: a repeated report updates the row instead of adding one. */
    externalId: text("external_id"),
    commitSha: text("commit_sha"),
    /** When the oldest commit in it was made. Lead time counts from here. */
    committedAt: timestamp("committed_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** Made to repair production, not to deliver planned work. */
    unplanned: boolean("unplanned").notNull().default(false),
    url: text("url"),
    note: text("note"),
    changeId: integer("change_id").references(() => changes.id, { onDelete: "set null" }),
    /** The incident this deployment caused. */
    incidentId: integer("incident_id").references(() => incidents.id, { onDelete: "set null" }),
    actorName: text("actor_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("deployments_external_key").on(table.serviceId, table.environment, table.externalId),
    index("deployments_service_idx").on(table.serviceId, table.startedAt),
    index("deployments_started_idx").on(table.startedAt),
    index("deployments_incident_idx").on(table.incidentId),
  ],
);

/* --------------------------------------------------------------- backups */

export const backupJobs = pgTable(
  "backup_jobs",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    method: text("method"),
    destination: text("destination"),
    /** Recovery point objective: older than this and the last copy is too old. */
    rpoHours: integer("rpo_hours").notNull().default(24),
    /** Recovery time objective, compared with what the last restore test took. */
    rtoMinutes: integer("rto_minutes"),
    retentionDays: integer("retention_days"),
    offsite: boolean("offsite").notNull().default(false),
    encrypted: boolean("encrypted").notNull().default(false),
    immutable: boolean("immutable").notNull().default(false),
    restoreTestDays: integer("restore_test_days").notNull().default(90),
    restoreTestedAt: timestamp("restore_tested_at", { withTimezone: true }),
    restoreMinutes: integer("restore_minutes"),
    restoreTestedByName: text("restore_tested_by_name"),
    serviceId: integer("service_id").references(() => services.id, { onDelete: "set null" }),
    assetId: integer("asset_id").references(() => assets.id, { onDelete: "set null" }),
    runbookId: integer("runbook_id").references(() => runbooks.id, { onDelete: "set null" }),
    severity: alertSeverityEnum("severity").notNull().default("critical"),
    active: boolean("active").notNull().default(true),
    tokenHash: text("token_hash").notNull(),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    /** What the alert sweep last found, so that it only acts on a change. */
    health: text("health").$type<BackupHealth>().notNull().default("waiting"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("backup_jobs_token_key").on(table.tokenHash), index("backup_jobs_service_idx").on(table.serviceId)],
);

export const backupRuns = pgTable(
  "backup_runs",
  {
    id: serial("id").primaryKey(),
    jobId: integer("job_id").notNull().references(() => backupJobs.id, { onDelete: "cascade" }),
    ok: boolean("ok").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    durationSeconds: integer("duration_seconds"),
    message: text("message"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("backup_runs_job_idx").on(table.jobId, table.at)],
);

/* ----------------------------------------------------------- postmortems */

/** Root cause and resolution stay on the incident; this holds what was learned. */
export const postmortems = pgTable(
  "postmortems",
  {
    id: serial("id").primaryKey(),
    incidentId: integer("incident_id").notNull().references(() => incidents.id, { onDelete: "cascade" }),
    status: text("status").$type<"draft" | "published">().notNull().default("draft"),
    summary: text("summary").notNull().default(""),
    impact: text("impact").notNull().default(""),
    contributingFactors: text("contributing_factors").notNull().default(""),
    wentWell: text("went_well").notNull().default(""),
    wentWrong: text("went_wrong").notNull().default(""),
    authorId: integer("author_id").references(() => users.id, { onDelete: "set null" }),
    authorName: text("author_name"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("postmortems_incident_key").on(table.incidentId)],
);

/* ------------------------------------------------------------------ types */

export type OnCallSchedule = typeof onCallSchedules.$inferSelect;
export type OnCallOverride = typeof onCallOverrides.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type Monitor = typeof monitors.$inferSelect;
export type Slo = typeof slos.$inferSelect;
export type Deployment = typeof deployments.$inferSelect;
export type BackupJob = typeof backupJobs.$inferSelect;
export type Postmortem = typeof postmortems.$inferSelect;

export type User = typeof users.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Runbook = typeof runbooks.$inferSelect;
export type Incident = typeof incidents.$inferSelect;
export type Webhook = typeof webhooks.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
export type Role = typeof roles.$inferSelect;
export type Permission = typeof permissions.$inferSelect;
export type Run = typeof runs.$inferSelect;
export type Change = typeof changes.$inferSelect;
export type AlertIntegration = typeof alertIntegrations.$inferSelect;
export type Alert = typeof alerts.$inferSelect;
export type EscalationPolicy = typeof escalationPolicies.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type Sheet = typeof sheets.$inferSelect;
export type SheetRow = typeof sheetRows.$inferSelect;
