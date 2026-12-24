import type { Change } from "@/db/schema";

export type ChangeStatus = Change["status"];
export type ChangeAction = "submit" | "approve" | "reject" | "start" | "complete" | "fail" | "cancel" | "reopen";

type Rule = { from: ChangeStatus[]; to: ChangeStatus; permission: "change:request" | "change:approve" };

export const CHANGE_RULES: Record<ChangeAction, Rule> = {
  submit: { from: ["draft"], to: "pending_approval", permission: "change:request" },
  approve: { from: ["pending_approval"], to: "approved", permission: "change:approve" },
  reject: { from: ["pending_approval"], to: "rejected", permission: "change:approve" },
  start: { from: ["approved"], to: "in_progress", permission: "change:request" },
  complete: { from: ["in_progress"], to: "completed", permission: "change:request" },
  fail: { from: ["in_progress"], to: "failed", permission: "change:request" },
  cancel: { from: ["draft", "pending_approval", "approved"], to: "cancelled", permission: "change:request" },
  reopen: { from: ["rejected", "cancelled"], to: "draft", permission: "change:request" },
};

/**
 * Next status for an action, or null when it is not allowed from here.
 * Standard changes are pre-approved by definition and emergencies cannot wait
 * for a sign-off, so both skip the approval queue on submit.
 */
export function nextStatus(status: ChangeStatus, action: ChangeAction, kind: Change["kind"]): ChangeStatus | null {
  const rule = CHANGE_RULES[action];
  if (!rule.from.includes(status)) return null;
  if (action === "submit" && kind !== "normal") return "approved";
  return rule.to;
}

export function availableActions(status: ChangeStatus): ChangeAction[] {
  return (Object.keys(CHANGE_RULES) as ChangeAction[]).filter((action) => CHANGE_RULES[action].from.includes(status));
}

/** Fields can only be edited until somebody has approved them. */
export function isEditable(status: ChangeStatus): boolean {
  return status === "draft" || status === "pending_approval";
}

/**
 * Four eyes. Whoever asked for a change or wrote its last version does not
 * approve it while somebody else can. If only the two of them may approve, the
 * one who did not write that version decides; somebody alone may do both.
 */
export function mayApprove(userId: number, change: Pick<Change, "requesterId" | "editedById">, approvers: number[]): boolean {
  const authors = [change.requesterId, change.editedById];
  const others = approvers.filter((id) => id !== userId);
  if (!authors.includes(userId) || others.length === 0) return true;
  if (others.some((id) => !authors.includes(id))) return false;
  return (change.editedById ?? change.requesterId) !== userId;
}

type Window = Pick<Change, "id" | "status" | "plannedStart" | "plannedEnd" | "serviceIds">;

const LIVE: ChangeStatus[] = ["pending_approval", "approved", "in_progress"];

/** Two live changes conflict when their windows overlap on a shared service. */
export function conflictsWith(a: Window, b: Window): boolean {
  if (a.id === b.id || !LIVE.includes(b.status)) return false;
  if (a.plannedStart >= b.plannedEnd || b.plannedStart >= a.plannedEnd) return false;
  return a.serviceIds.some((id) => b.serviceIds.includes(id));
}
