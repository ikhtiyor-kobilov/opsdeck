import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { permissions, rolePermissions, roles } from "@/db/schema";
import type { SessionUser } from "@/lib/auth";
import { translate } from "@/lib/dictionaries";

/**
 * Permission catalogue. Roles↔permissions live in Postgres (`roles`,
 * `permissions`, `role_permissions`) and are editable from the admin UI, so
 * access control is data — not code. The map below is only the cold-start
 * fallback used before the matrix has been read from the database.
 */

export const PERMISSION_CATALOGUE: { key: string; category: string; description: string }[] = [
  { key: "content:read", category: "content", description: "Read the console" },
  { key: "content:write", category: "content", description: "Create and edit runbooks, services, incidents" },
  { key: "content:delete", category: "content", description: "Delete runbooks and services" },
  { key: "incident:command", category: "incidents", description: "Declare and command incidents" },
  {
    key: "incident:edit-core",
    category: "incidents",
    description: "Edit core incident fields (title, severity, service, commander, runbook, detected time)",
  },
  { key: "runbook:run", category: "runbooks", description: "Execute runbooks as guided runs" },
  { key: "runbook:publish", category: "runbooks", description: "Publish runbooks" },
  { key: "reminder:manage", category: "operations", description: "Create alarms and reminders" },
  { key: "team:manage", category: "admin", description: "Manage members and roles" },
  { key: "rbac:manage", category: "admin", description: "Edit the permission matrix" },
  { key: "integrations:manage", category: "admin", description: "Manage webhooks and alerting" },
  { key: "alert:manage", category: "operations", description: "Acknowledge, resolve and escalate alerts" },
  { key: "alert:configure", category: "admin", description: "Manage alert integrations and escalation policies" },
  { key: "note:write", category: "knowledge", description: "Write notes" },
  { key: "document:write", category: "knowledge", description: "Write documents and guides, upload files" },
  { key: "sheet:write", category: "knowledge", description: "Create tables and fill them in" },
  { key: "workspace:manage", category: "admin", description: "Open the control panel: sections, workspace settings, everybody's content" },
  { key: "task:manage", category: "operations", description: "Create and work tasks" },
  { key: "change:request", category: "changes", description: "Raise and implement change requests" },
  { key: "change:approve", category: "changes", description: "Approve or reject change requests" },
  { key: "oncall:manage", category: "operations", description: "Edit on-call schedules" },
  { key: "oncall:override", category: "operations", description: "Take over or hand over a shift" },
  { key: "monitor:manage", category: "operations", description: "Create and edit monitors and SLOs" },
  { key: "deployment:write", category: "changes", description: "Report deployments, also from CI" },
  { key: "asset:write", category: "operations", description: "Edit the inventory, also from scripts" },
  { key: "backup:manage", category: "operations", description: "Edit backup jobs and record restore tests" },
  { key: "postmortem:write", category: "incidents", description: "Write and publish postmortems" },
];

/** Any of these opens the control panel; each of its pages checks its own. */
export const ADMIN_PERMISSIONS = ["workspace:manage", "team:manage", "integrations:manage", "alert:configure"];

export const ROLE_KEYS = ["admin", "editor", "operator", "viewer"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

const DEFAULT_MATRIX: Record<string, string[]> = {
  admin: PERMISSION_CATALOGUE.map((p) => p.key),
  editor: [
    "content:read",
    "content:write",
    "content:delete",
    "incident:command",
    "runbook:run",
    "runbook:publish",
    "reminder:manage",
    "alert:manage",
    "note:write",
    "document:write",
    "sheet:write",
    "task:manage",
    "change:request",
    "oncall:manage",
    "oncall:override",
    "monitor:manage",
    "deployment:write",
    "asset:write",
    "backup:manage",
    "postmortem:write",
  ],
  // Engineer: runs runbooks and works incidents, does not curate knowledge or access.
  operator: [
    "content:read",
    "incident:command",
    "runbook:run",
    "reminder:manage",
    "alert:manage",
    "note:write",
    "document:write",
    "sheet:write",
    "task:manage",
    "change:request",
    "oncall:override",
    "deployment:write",
    "asset:write",
    "postmortem:write",
  ],
  viewer: ["content:read"],
};

type Matrix = Map<string, Set<string>>;

const globalForRbac = globalThis as typeof globalThis & {
  __opscraftRbacMatrix?: Matrix;
  __opscraftRbacLoadedAt?: number;
};

const CACHE_TTL_MS = 30_000;

function invalidateRbacCache() {
  globalForRbac.__opscraftRbacMatrix = undefined;
  globalForRbac.__opscraftRbacLoadedAt = undefined;
}

async function loadMatrix(force = false): Promise<Matrix> {
  const fresh = globalForRbac.__opscraftRbacLoadedAt && Date.now() - globalForRbac.__opscraftRbacLoadedAt < CACHE_TTL_MS;
  if (fresh && !force && globalForRbac.__opscraftRbacMatrix) return globalForRbac.__opscraftRbacMatrix;

  const matrix: Matrix = new Map();
  let loaded = false;
  try {
    const rows = await db.select().from(rolePermissions);
    for (const row of rows) {
      const set = matrix.get(row.roleKey) ?? new Set<string>();
      set.add(row.permissionKey);
      matrix.set(row.roleKey, set);
    }
    loaded = rows.length > 0;
  } catch {
    /* database not ready — fall back to the code-level defaults below */
  }

  // A role with every permission revoked has no rows. That is a decision, not
  // missing data, so defaults only apply when the table could not be read.
  for (const [role, perms] of Object.entries(DEFAULT_MATRIX)) {
    if (!matrix.has(role)) matrix.set(role, new Set(loaded ? [] : perms));
  }

  globalForRbac.__opscraftRbacMatrix = matrix;
  globalForRbac.__opscraftRbacLoadedAt = Date.now();
  return matrix;
}

/**
 * Seed the RBAC tables. Idempotent, and careful about upgrades: default grants
 * are only written for a role or permission that did not exist yet. Re-adding
 * the whole matrix on every boot would silently undo what an administrator
 * revoked.
 */
export async function ensureRbacSeeded() {
  const newRoles = await db
    .insert(roles)
    .values(ROLE_KEYS.map((key) => ({ key, name: translate("en", `role.${key}`), isSystem: true })))
    .onConflictDoNothing()
    .returning({ key: roles.key });
  const newPermissions = await db
    .insert(permissions)
    .values(PERMISSION_CATALOGUE)
    .onConflictDoNothing()
    .returning({ key: permissions.key });

  const freshRoles = new Set(newRoles.map((r) => r.key));
  const freshPermissions = new Set(newPermissions.map((p) => p.key));
  const grants = Object.entries(DEFAULT_MATRIX).flatMap(([roleKey, keys]) =>
    keys
      .filter((key) => freshRoles.has(roleKey) || freshPermissions.has(key))
      .map((permissionKey) => ({ roleKey, permissionKey })),
  );
  if (grants.length > 0) await db.insert(rolePermissions).values(grants).onConflictDoNothing();

  await loadMatrix(true);
}

export async function getMatrix(): Promise<Matrix> {
  return loadMatrix();
}

/** Synchronous check against the cached matrix (DB-backed once warmed). */
export function hasPermission(role: string | undefined | null, permission: string): boolean {
  if (!role) return false;
  const matrix = globalForRbac.__opscraftRbacMatrix;
  if (matrix?.has(role)) return matrix.get(role)!.has(permission);
  return (DEFAULT_MATRIX[role] ?? []).includes(permission);
}

export function canWrite(user: SessionUser | null, permission = "content:write") {
  return hasPermission(user?.role, permission);
}

export async function grantPermission(roleKey: string, permissionKey: string, granted: boolean) {
  if (granted) {
    await db
      .insert(rolePermissions)
      .values({ roleKey, permissionKey })
      .onConflictDoNothing();
  } else {
    await db
      .delete(rolePermissions)
      .where(and(eq(rolePermissions.roleKey, roleKey), eq(rolePermissions.permissionKey, permissionKey)));
  }
  invalidateRbacCache();
  await loadMatrix(true);
}
