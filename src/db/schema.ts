import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ enums */

export const userRoleEnum = pgEnum("user_role", ["admin", "editor", "viewer"]);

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
    passwordHash: text("password_hash").notNull(),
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
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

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
    onCallChannel: text("on_call_channel"),
    repoUrl: text("repo_url"),
    dashboardUrl: text("dashboard_url"),
    logsUrl: text("logs_url"),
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

export type RunStep = { text: string; done: boolean; doneAt: string | null };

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

export const actionItems = pgTable(
  "action_items",
  {
    id: serial("id").primaryKey(),
    incidentId: integer("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    owner: text("owner"),
    priority: text("priority").notNull().default("medium"),
    dueDate: timestamp("due_date", { withTimezone: true }),
    done: boolean("done").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("action_items_incident_idx").on(table.incidentId)],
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

/* ---------------------------------------------------------------- on-call */

export const oncallShifts = pgTable(
  "oncall_shifts",
  {
    id: serial("id").primaryKey(),
    rotation: text("rotation").notNull().default("Primary"),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    serviceId: integer("service_id").references(() => services.id, {
      onDelete: "set null",
    }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("oncall_window_idx").on(table.startsAt, table.endsAt)],
);

/* --------------------------------------------------------------- activity */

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

/* ------------------------------------------------------------------ types */

export type User = typeof users.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Runbook = typeof runbooks.$inferSelect;
export type Incident = typeof incidents.$inferSelect;
export type IncidentUpdate = typeof incidentUpdates.$inferSelect;
export type IncidentLink = typeof incidentLinks.$inferSelect;
export type IncidentAttachment = typeof incidentAttachments.$inferSelect;
export type ActionItem = typeof actionItems.$inferSelect;
export type OncallShift = typeof oncallShifts.$inferSelect;
export type Activity = typeof activityLog.$inferSelect;
export type Webhook = typeof webhooks.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
export type Role = typeof roles.$inferSelect;
export type Permission = typeof permissions.$inferSelect;
export type AppSetting = typeof settings.$inferSelect;
export type Run = typeof runs.$inferSelect;
export type RunbookRevision = typeof runbookRevisions.$inferSelect;
