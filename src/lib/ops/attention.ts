import { and, asc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { backupJobs, changes, incidents, monitors, services, tasks } from "@/db/schema";
import { listAssets } from "@/lib/ops/assets";
import { DEFAULT_CERT_WARN_DAYS, certSeverity, daysLeft } from "@/lib/ops/monitor-rules";
import { listAlerts } from "@/lib/ops/queries";
import { listSlos } from "@/lib/ops/slos";
import type { SectionKey } from "@/lib/sections";

export type AttentionKind = "alert" | "incident" | "slo" | "backup" | "certificate" | "approval" | "task" | "asset";
export type AttentionItem = {
  key: string;
  kind: AttentionKind;
  /** 0 = somebody has to act now, 1 = today, 2 = this week. */
  urgency: 0 | 1 | 2;
  title: string;
  context: string | null;
  /** Dictionary key of the short reason, with its values. */
  reason: string;
  values?: Record<string, string | number>;
  href: string;
  since: Date | null;
  /** Where an alert came from; its title is translated when the console raised it. */
  source?: string;
  /** Set for an alert nobody has acknowledged yet. */
  alertId?: number;
};

const PER_KIND = 8;

/**
 * One queue from every corner of the console, worst first. An alert the console
 * raised itself about a backup, a certificate or an SLO stands for the thing it
 * is about, so nothing is listed twice.
 */
export async function loadAttention(userId: number, open: ReadonlySet<SectionKey>, canApprove: boolean): Promise<{ items: AttentionItem[]; budgets: number }> {
  const when = <T,>(section: SectionKey, query: () => Promise<T[]>): Promise<T[]> => (open.has(section) ? query() : Promise.resolve([]));
  const now = new Date();
  const [live, openIncidents, slos, backups, certificates, approvals, late, machines] = await Promise.all([
    when("alerts", async () => (await listAlerts({ state: "live", limit: 60 })).filter((alert) => alert.status === "firing" || (alert.status === "acknowledged" && alert.severity === "critical"))),
    when("incidents", () =>
      db.select({ id: incidents.id, ref: incidents.ref, title: incidents.title, severity: incidents.severity, status: incidents.status, detectedAt: incidents.detectedAt, commanderId: incidents.commanderId, service: services.name }).from(incidents).leftJoin(services, eq(services.id, incidents.serviceId)).where(ne(incidents.status, "resolved")).orderBy(incidents.severity, incidents.detectedAt).limit(PER_KIND),
    ),
    when("slos", async () => (await listSlos()).filter((slo) => slo.status.state === "exhausted" || slo.status.state === "burning")),
    when("backups", () => db.select({ id: backupJobs.id, name: backupJobs.name, health: backupJobs.health, at: backupJobs.lastSuccessAt }).from(backupJobs).where(and(eq(backupJobs.active, true), inArray(backupJobs.health, ["failed", "overdue", "untested"]))).limit(PER_KIND)),
    when("monitors", () => db.select({ id: monitors.id, name: monitors.name, expires: monitors.certExpiresAt, config: monitors.config }).from(monitors).where(and(eq(monitors.active, true), lt(monitors.certExpiresAt, new Date(now.getTime() + 180 * 86_400_000)))).orderBy(asc(monitors.certExpiresAt)).limit(40)),
    canApprove
      ? when("changes", () => db.select({ id: changes.id, ref: changes.ref, title: changes.title, start: changes.plannedStart }).from(changes).where(and(eq(changes.status, "pending_approval"), or(isNull(changes.requesterId), ne(changes.requesterId, userId)))).orderBy(asc(changes.plannedStart)).limit(PER_KIND))
      : [],
    when("tasks", () => db.select({ id: tasks.id, ref: tasks.ref, title: tasks.title, dueAt: tasks.dueAt }).from(tasks).where(and(ne(tasks.status, "done"), eq(tasks.assigneeId, userId), lt(tasks.dueAt, now))).orderBy(sql`${tasks.dueAt}`).limit(PER_KIND)),
    when("assets", async () => (await listAssets({ status: "active" })).filter((asset) => asset.issues.includes("support_over") || asset.issues.includes("no_backup")).slice(0, PER_KIND)),
  ]);

  const covered = new Set(live.map((alert) => alert.fingerprint));
  const items: AttentionItem[] = [
    ...live.map<AttentionItem>((alert) => ({
      key: `alert-${alert.id}`, kind: "alert", urgency: alert.severity === "critical" ? 0 : alert.severity === "warning" ? 1 : 2,
      title: alert.title, context: alert.serviceName, reason: `al.status.${alert.status}`, href: `/alerts?focus=${alert.id}`, since: alert.firingSince, source: alert.source,
      ...(alert.status === "firing" ? { alertId: alert.id } : {}),
    })),
    ...openIncidents.map<AttentionItem>((incident) => ({
      key: `incident-${incident.id}`, kind: "incident", urgency: incident.severity === "sev1" || incident.severity === "sev2" ? 0 : 1,
      title: incident.title, context: [incident.severity.toUpperCase(), incident.service].filter(Boolean).join(", "), reason: incident.commanderId === null ? "inc.noCommander" : `status.${incident.status}`, href: `/incidents/${incident.id}`, since: incident.detectedAt,
    })),
    ...slos.filter((slo) => !covered.has(`slo:${slo.id}`)).map<AttentionItem>((slo) => ({
      key: `slo-${slo.id}`, kind: "slo", urgency: slo.status.state === "burning" ? 0 : 1,
      title: `${slo.serviceName}: ${slo.name}`, context: null, reason: `slo.state.${slo.status.state}`, href: `/slos/${slo.id}`, since: null,
    })),
    ...backups.filter((job) => !covered.has(`backup:${job.id}`)).map<AttentionItem>((job) => ({
      key: `backup-${job.id}`, kind: "backup", urgency: job.health === "untested" ? 2 : 1, title: job.name, context: null, reason: `bk.health.${job.health}`, href: `/backups?open=${job.id}#backup-${job.id}`, since: job.at,
    })),
    ...certificates.flatMap<AttentionItem>((monitor) => {
      const severity = certSeverity(monitor.expires, monitor.config.certWarnDays ?? DEFAULT_CERT_WARN_DAYS, now);
      if (!severity || covered.has(`certificate:${monitor.id}`)) return [];
      return [{ key: `cert-${monitor.id}`, kind: "certificate", urgency: severity === "critical" ? 0 : 1, title: monitor.name, context: null, reason: "mon.certDays", values: { count: Math.max(0, daysLeft(monitor.expires!, now)) }, href: `/monitors/${monitor.id}`, since: null }];
    }),
    ...approvals.map<AttentionItem>((change) => ({ key: `change-${change.id}`, kind: "approval", urgency: change.start.getTime() - now.getTime() < 86_400_000 ? 1 : 2, title: change.title, context: change.ref, reason: "ch.viewApproval", href: `/changes/${change.id}`, since: null })),
    ...late.map<AttentionItem>((task) => ({ key: `task-${task.id}`, kind: "task", urgency: 1, title: task.title, context: task.ref, reason: "att.late", href: `/tasks?open=${task.id}`, since: task.dueAt })),
    ...machines.map<AttentionItem>((asset) => ({ key: `asset-${asset.id}`, kind: "asset", urgency: 2, title: asset.name, context: asset.os, reason: `as.issue.${asset.issues.includes("support_over") ? "support_over" : "no_backup"}`, href: `/assets/${asset.id}`, since: null })),
  ];
  // Sorting is stable, so within one urgency the order above holds: alerts, incidents, budgets, backups.
  return { items: items.sort((a, b) => a.urgency - b.urgency), budgets: slos.length };
}
