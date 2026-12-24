import { logActivity, type SessionUser } from "@/lib/auth";

/** Shorthand for the audit entry almost every write route ends with. */
export function audit(user: Pick<SessionUser, "id" | "name">, verb: string, entity: string, entityId: number | null, summary: string) {
  return logActivity({ actorId: user.id, actorName: user.name, verb, entity, entityId, summary });
}
