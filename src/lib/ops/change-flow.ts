import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { changes, users, type Change } from "@/db/schema";
import { HttpError } from "@/lib/api";
import { audit } from "@/lib/audit";
import { baseUrl } from "@/lib/base-url";
import { notifyUsers } from "@/lib/notifications";
import { releaseSuppressed } from "@/lib/ops/alerts";
import { CHANGE_RULES, mayApprove, nextStatus, type ChangeAction } from "@/lib/ops/changes";
import { hasPermission } from "@/lib/rbac";
import { dispatchWebhooks } from "@/lib/webhooks";

type Actor = { id: number; name: string; role: string };

const VERB: Record<ChangeAction, string> = {
  submit: "submitted",
  approve: "approved",
  reject: "rejected",
  start: "started",
  complete: "completed",
  fail: "failed",
  cancel: "cancelled",
  reopen: "reopened",
};

async function approverIds(exceptUserId: number) {
  const rows = await db.select({ id: users.id, role: users.role }).from(users).where(and(eq(users.active, true), ne(users.id, exceptUserId)));
  return rows.filter((row) => hasPermission(row.role, "change:approve")).map((row) => row.id);
}

/** `seen` is the `updatedAt` of the version the approver read. An approval counts for that version only. */
export async function moveChange(id: number, action: ChangeAction, note: string | null, actor: Actor, seen?: Date): Promise<Change> {
  if (!hasPermission(actor.role, CHANGE_RULES[action].permission)) throw new HttpError("Insufficient permissions", 403);
  const [current] = await db.select().from(changes).where(eq(changes.id, id)).limit(1);
  if (!current) throw new HttpError("Change not found", 404);
  const status = nextStatus(current.status, action, current.kind);
  if (!status) throw new HttpError(`A change that is ${current.status.replace("_", " ")} cannot be ${VERB[action]}`, 409);

  if (action === "approve") {
    if (!mayApprove(actor.id, current, await approverIds(actor.id))) throw new HttpError("Somebody who did not write this change has to approve it", 403);
    if (seen?.getTime() !== current.updatedAt.getTime()) throw new HttpError("Somebody has just updated this change. Reload the page.", 409);
  }
  if ((action === "reject" || action === "fail") && !note) throw new HttpError("Write a short note explaining why", 422);
  if (action === "submit" && current.kind !== "emergency" && !current.rollbackPlan) {
    throw new HttpError("Add a rollback plan before submitting", 422);
  }
  if ((action === "submit" || action === "approve") && current.plannedEnd < new Date()) {
    throw new HttpError("The planned window is already over. Update the times first.", 422);
  }

  const now = new Date();
  const decided = action === "approve" || action === "reject" || (action === "submit" && status === "approved");
  const [updated] = await db
    .update(changes)
    .set({
      status,
      updatedAt: now,
      ...(decided
        ? { approverId: action === "submit" ? null : actor.id, approverName: action === "submit" ? null : actor.name, decidedAt: now, decisionNote: note }
        : {}),
      ...(action === "reopen" ? { approverId: null, approverName: null, decidedAt: null, decisionNote: null } : {}),
      ...(action === "start" ? { actualStart: now } : {}),
      ...(action === "complete" || action === "fail" ? { actualEnd: now, outcomeNote: note } : {}),
    })
    // Compare-and-set, so two people cannot take different decisions at once.
    .where(
      and(
        eq(changes.id, id),
        eq(changes.status, current.status),
        // Postgres keeps microseconds, JavaScript does not.
        action === "approve" ? sql`date_trunc('milliseconds', ${changes.updatedAt}) = ${current.updatedAt.toISOString()}::timestamptz` : undefined,
      ),
    )
    .returning();
  if (!updated) throw new HttpError("Somebody has just updated this change. Reload the page.", 409);

  await audit(actor, VERB[action], "change", id, `${VERB[action]} ${updated.ref}: ${updated.title}`);
  dispatchWebhooks("change.status_changed", { id, ref: updated.ref, title: updated.title, from: current.status, status, risk: updated.risk, url: `${baseUrl()}/changes/${id}` });

  if (status === "pending_approval") {
    await notifyUsers(await approverIds(actor.id), (t) => ({ kind: "alert", title: t("n.changeApproval", { ref: updated.ref }), body: updated.title, href: `/changes/${id}`, icon: "change" }));
  } else {
    const involved = [updated.requesterId, updated.implementerId].filter((userId): userId is number => userId !== null && userId !== actor.id);
    await notifyUsers(involved, (t) => ({ kind: "system", title: `${updated.ref}: ${t(`ch.status.${status}`)}`, body: note ?? updated.title, href: `/changes/${id}`, icon: "change" }));
  }
  if (["completed", "failed", "cancelled"].includes(status)) await releaseSuppressed(id);
  return updated;
}
