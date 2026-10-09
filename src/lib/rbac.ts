import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { permissions, rolePermissions, roles } from "@/db/schema";
import type { SessionUser } from "@/lib/auth";

/**
 * Permission catalogue. Roles↔permissions live in Postgres (`roles`,
 * `permissions`, `role_permissions`) and are editable from the admin UI, so
 * access control is data — not code. The map below is only the cold-start
 * fallback used before the matrix has been read from the database.
 */

export const PERMISSION_CATALOGUE: { key: string; category: string; description: string }[] = [
  { key: "content:read", category: "content", description: "Read the console" },
  { key: "content:write", category: "content", description: "Create and edit runbooks, services, incidents" },
  { key: "content:delete", category: "content", description: "Delete runbooks, services and incidents" },
  { key: "incident:command", category: "incidents", description: "Declare and command incidents" },
  {
    key: "incident:edit-core",
    category: "incidents",
    description: "Edit core incident fields (title, severity, service, commander, runbook, detected time)",
  },
  { key: "runbook:run", category: "runbooks", description: "Execute runbooks as guided runs" },
  { key: "runbook:publish", category: "runbooks", description: "Publish runbooks" },
  { key: "oncall:manage", category: "operations", description: "Schedule on-call shifts" },
  { key: "reminder:manage", category: "operations", description: "Create alarms and reminders" },
  { key: "team:manage", category: "admin", description: "Manage members and roles" },
  { key: "rbac:manage", category: "admin", description: "Edit the permission matrix" },
  { key: "integrations:manage", category: "admin", description: "Manage webhooks and alerting" },
];

export const ROLE_KEYS = ["admin", "editor", "viewer"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const ROLE_LABELS: Record<RoleKey, { uz: string; en: string; ru: string }> = {
  admin: { uz: "Admin", en: "Admin", ru: "Админ" },
  editor: { uz: "Editor", en: "Editor", ru: "Редактор" },
  viewer: { uz: "Viewer", en: "Viewer", ru: "Наблюдатель" },
};

const DEFAULT_MATRIX: Record<string, string[]> = {
  admin: PERMISSION_CATALOGUE.map((p) => p.key),
  editor: [
    "content:read",
    "content:write",
    "content:delete",
    "incident:command",
    "runbook:run",
    "runbook:publish",
    "oncall:manage",
    "reminder:manage",
  ],
  viewer: ["content:read"],
};

type Matrix = Map<string, Set<string>>;

const globalForRbac = globalThis as typeof globalThis & {
  __opsdeckRbacMatrix?: Matrix;
  __opsdeckRbacLoadedAt?: number;
};

const CACHE_TTL_MS = 30_000;

export function invalidateRbacCache() {
  globalForRbac.__opsdeckRbacMatrix = undefined;
  globalForRbac.__opsdeckRbacLoadedAt = undefined;
}

async function loadMatrix(force = false): Promise<Matrix> {
  const fresh = globalForRbac.__opsdeckRbacLoadedAt && Date.now() - globalForRbac.__opsdeckRbacLoadedAt < CACHE_TTL_MS;
  if (fresh && !force && globalForRbac.__opsdeckRbacMatrix) return globalForRbac.__opsdeckRbacMatrix;

  const matrix: Matrix = new Map();
  try {
    const rows = await db.select().from(rolePermissions);
    for (const row of rows) {
      const set = matrix.get(row.roleKey) ?? new Set<string>();
      set.add(row.permissionKey);
      matrix.set(row.roleKey, set);
    }
  } catch {
    /* database not ready — fall back to the code-level defaults below */
  }

  for (const [role, perms] of Object.entries(DEFAULT_MATRIX)) {
    if (!matrix.has(role)) matrix.set(role, new Set(perms));
  }

  globalForRbac.__opsdeckRbacMatrix = matrix;
  globalForRbac.__opsdeckRbacLoadedAt = Date.now();
  return matrix;
}

/** Seed the RBAC tables. Idempotent — safe to call on every boot. */
export async function ensureRbacSeeded() {
  for (const role of ROLE_KEYS) {
    await db
      .insert(roles)
      .values({ key: role, name: role, isSystem: true })
      .onConflictDoNothing();
  }

  const existingPermissions = await db.select().from(permissions);
  const known = new Set(existingPermissions.map((p) => p.key));
  for (const permission of PERMISSION_CATALOGUE) {
    if (!known.has(permission.key)) {
      await db.insert(permissions).values(permission).onConflictDoNothing();
    }
  }

  await db
    .insert(rolePermissions)
    .values(
      Object.entries(DEFAULT_MATRIX).flatMap(([role, perms]) =>
        perms.map((permissionKey) => ({ roleKey: role, permissionKey })),
      ),
    )
    .onConflictDoNothing();

  await loadMatrix(true);
}

export async function getMatrix(): Promise<Matrix> {
  return loadMatrix();
}

export async function roleHasPermission(role: string, permission: string): Promise<boolean> {
  const matrix = await loadMatrix();
  return matrix.get(role)?.has(permission) ?? false;
}

/** Synchronous check against the cached matrix (DB-backed once warmed). */
export function hasPermission(role: string | undefined | null, permission: string): boolean {
  if (!role) return false;
  const matrix = globalForRbac.__opsdeckRbacMatrix;
  if (matrix?.has(role)) return matrix.get(role)!.has(permission);
  return (DEFAULT_MATRIX[role] ?? []).includes(permission);
}

export function canWrite(user: SessionUser | null, permission = "content:write") {
  return hasPermission(user?.role, permission);
}

export function isAdmin(user: SessionUser | null) {
  return hasPermission(user?.role, "team:manage");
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
