import { eq, or, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { SessionUser } from "@/lib/auth";
import type { Visibility } from "@/lib/knowledge/options";
import { hasPermission } from "@/lib/rbac";

/**
 * One rule for notes, documents and tables. A private record exists for its
 * owner alone. A shared one is read by everybody in the section and edited by
 * whoever may write there; only the owner, or somebody allowed to delete
 * content, may delete it or make it private.
 */
export type Owned = { ownerId: number | null; visibility: Visibility };
type Person = Pick<SessionUser, "id" | "role">;

export const canSee = (record: Owned, user: Person) => record.ownerId === user.id || record.visibility === "team";
export const canChange = (record: Owned, user: Person, permission: string) => canSee(record, user) && hasPermission(user.role, permission);
export const canControl = (record: Owned, user: Person) => record.ownerId === user.id || (record.visibility === "team" && hasPermission(user.role, "content:delete"));

/** The same rule as a query filter. */
export const visibleTo = (table: { ownerId: AnyPgColumn; visibility: AnyPgColumn }, userId: number): SQL => or(eq(table.ownerId, userId), eq(table.visibility, "team"))!;
