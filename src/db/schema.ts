import type { SheetCells, SheetColumn } from "@/lib/knowledge/sheets";
import type { DocumentKind, Visibility } from "@/lib/knowledge/options";
import type { Track } from "@/lib/ops/options";
import type { Preferences } from "@/lib/preferences";
import {
  boolean,
  customType,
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

/** Raw bytes. Base64 in a text column would take a third more space. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/* ------------------------------------------------------------------ enums */

// `operator` = engineer: runs runbooks, works tasks and writes notes and
// documents, without curating the knowledge base or access control.
export const userRoleEnum = pgEnum("user_role", ["admin", "editor", "operator", "viewer"]);

export const taskStatusEnum = pgEnum("task_status", ["todo", "in_progress", "blocked", "done"]);

export const runbookStatusEnum = pgEnum("runbook_status", [
  "draft",
  "published",
  "deprecated",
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

/* ------------------------------------------------------------------ types */


export type User = typeof users.$inferSelect;
export type Runbook = typeof runbooks.$inferSelect;
export type Webhook = typeof webhooks.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
export type Role = typeof roles.$inferSelect;
export type Permission = typeof permissions.$inferSelect;
export type Run = typeof runs.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type Sheet = typeof sheets.$inferSelect;
export type SheetRow = typeof sheetRows.$inferSelect;
