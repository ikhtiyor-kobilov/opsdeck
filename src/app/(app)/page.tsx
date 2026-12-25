import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Archive, Check, CircleAlert, GitPullRequest, Lock, ListTodo, Bell, ChevronRight, Server, Target, type LucideIcon } from "lucide-react";
import { AlertActions } from "@/components/alert-actions";
import { AuroraScene } from "@/components/aurora-scene";
import { DeploymentStatusChip } from "@/components/deployment-list";
import { ServiceBoard } from "@/components/service-board";
import { Elapsed, Time } from "@/components/time";
import { Avatar, Chip, EmptyState, Meter, Panel, PanelHeader, Readouts } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { type AttentionKind, loadAttention } from "@/lib/ops/attention";
import { loadCatalogue } from "@/lib/ops/catalogue";
import { listDeployments } from "@/lib/ops/deployments";
import { onCallNow } from "@/lib/ops/oncall-store";
import { getDeck, getPulse, getSetup, listAlerts, listMemberOptions } from "@/lib/ops/queries";
import { alertText, serviceTiles } from "@/lib/ops/service-board";
import { hasPermission } from "@/lib/rbac";
import type { SectionKey } from "@/lib/sections";
import { getSettings, sectionsFor } from "@/lib/settings";
import { CHANGE_STATUS, cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.deck") };
}

const ICON: Record<AttentionKind, LucideIcon> = { alert: Bell, incident: CircleAlert, slo: Target, backup: Archive, certificate: Lock, approval: GitPullRequest, task: ListTodo, asset: Server };
const SHOWN = 12;

const SETUP = [
  { key: "services", section: "services", href: "/services?new=1", permission: "content:write" },
  { key: "monitors", section: "monitors", href: "/monitors?new=1", permission: "monitor:manage" },
  { key: "oncall", section: "oncall", href: "/oncall?new=1", permission: "oncall:manage" },
  { key: "escalation", section: "alerts", href: "/admin/integrations?tab=escalation", permission: "alert:configure" },
  { key: "backups", section: "backups", href: "/backups?new=1", permission: "backup:manage" },
  { key: "runbooks", section: "runbooks", href: "/runbooks/new", permission: "content:write" },
] as const;

export default async function DeckPage() {
  const [user, { t, locale }, settings] = await Promise.all([requireUser(), getI18n(), getSettings()]);
  const open = await sectionsFor(user.role);
  const allowed = (section: SectionKey, permission: string) => open.has(section) && hasPermission(user.role, permission);
  const [deck, { items: attention, budgets }, pulse, alerts, catalogue, duty, deployments, members, setup] = await Promise.all([
    getDeck(user.id, open),
    loadAttention(user.id, open, hasPermission(user.role, "change:approve")),
    getPulse(user.id, open),
    open.has("alerts") ? listAlerts({ state: "live", limit: 100 }) : [],
    open.has("services") || open.has("monitors") ? loadCatalogue() : null,
    open.has("oncall") ? onCallNow() : [],
    open.has("deployments") ? listDeployments({ limit: 6 }) : [],
    listMemberOptions(),
    getSetup(),
  ]);
  const now = new Date();
  const urgent = attention.filter((item) => item.urgency === 0).length;
  const { firing } = pulse;
  const troubled = catalogue?.services.filter((row) => row.health.status !== "operational" && row.health.status !== "maintenance") ?? [];
  const steps = SETUP.filter((step) => allowed(step.section, step.permission));
  const undone = steps.filter((step) => !setup[step.key]);
  const person = (id: number) => members.find((member) => member.id === id);
  const more = (href: string) => (
    <Link href={href} className="btn btn-ghost btn-sm">
      {t("common.viewAll")}
    </Link>
  );
  const empty = (text: string) => <p className="px-4 py-4 text-[14px] text-muted">{text}</p>;
  const panel = (section: SectionKey, title: string, none: string, rows: ReactNode[]) =>
    open.has(section) ? (
      <Panel as="section">
        <PanelHeader title={title} action={more(`/${section}`)} />
        {rows.length === 0 ? empty(none) : <ul className="divide-y divide-line">{rows}</ul>}
      </Panel>
    ) : null;

  const figures = [
    ...(open.has("alerts") ? [{ label: t("al.status.firing"), value: firing, tone: firing > 0 ? ("danger" as const) : ("default" as const), href: "/alerts" }] : []),
    ...(open.has("incidents") ? [{ label: t("deck.openIncidents"), value: pulse.incidents, tone: pulse.incidents > 0 ? ("danger" as const) : ("default" as const), href: "/incidents?status=open" }] : []),
    ...(open.has("services") && catalogue ? [{ label: t("deck.healthy"), value: `${catalogue.services.length - troubled.length}/${catalogue.services.length}`, tone: troubled.length > 0 ? ("warn" as const) : ("default" as const), href: "/services" }] : []),
    ...(open.has("slos") ? [{ label: t("deck.budgets"), value: budgets, tone: budgets > 0 ? ("warn" as const) : ("default" as const), href: "/slos" }] : []),
    ...(open.has("backups") ? [{ label: t("deck.backups"), value: pulse.backupsBad, tone: pulse.backupsBad > 0 ? ("warn" as const) : ("default" as const), href: "/backups" }] : []),
  ];

  const checklist = undone.length > 0 && steps.length > 1 ? (
    <Panel as="section">
      <PanelHeader title={t("setup.title")} subtitle={t("setup.hint")} action={<span className="figure text-[14px]">{steps.length - undone.length}/{steps.length}</span>} />
      <div className="px-4 pt-4">
        <Meter value={(steps.length - undone.length) / steps.length} label={t("setup.title")} />
      </div>
      <ul className="grid gap-x-6 p-2 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((step) => (
          <li key={step.key}>
            {setup[step.key] ? (
              <span className="flex items-center gap-2.5 px-2 py-2 text-[14px] text-muted">
                <Check size={16} className="shrink-0 text-ok" aria-label={t("common.yes")} /> {t(`setup.${step.key}`)}
              </span>
            ) : (
              <Link href={step.href} className="flex items-center gap-2.5 rounded-control px-2 py-2 text-[14px] font-medium hover:bg-surface-2">
                <ChevronRight size={16} className="shrink-0 text-accent" aria-hidden /> {t(`setup.${step.key}`)}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  ) : null;
  // On an empty console the checklist is the work. Later the queue is, and the rest of the list can wait below it.
  const fresh = attention.length === 0 && steps.length - undone.length < 3;

  return (
    <div className="space-y-5">
      <section className="deck-hero -mt-5! sm:-mt-7!">
        <AuroraScene variant="hero" effects={user.preferences.effects ?? settings.effects} />
        <div>
          <h1 className="text-[clamp(20px,2vw,24px)]">{t("nav.deck")}</h1>
          <p className="mt-1.5 flex items-center gap-2.5 text-[14px]">
            <span className={cn("beacon", urgent > 0 && "bg-fire")} data-live={firing > 0} />
            {urgent > 0 ? t("deck.urgent", { count: urgent }) : attention.length > 0 ? t("deck.noUrgent", { count: attention.length }) : t("deck.calm")}
          </p>
        </div>
        {allowed("incidents", "incident:command") ? (
          <Link href="/incidents/new" className="btn btn-danger">
            <CircleAlert size={16} /> {t("inc.declare")}
          </Link>
        ) : null}
      </section>

      {figures.length > 0 ? <Readouts items={figures} /> : null}

      {fresh ? checklist : null}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel as="section">
            <PanelHeader title={t("att.title")} subtitle={attention.length > SHOWN ? t("att.shown", { shown: SHOWN, count: attention.length }) : undefined} />
            {attention.length === 0 ? <EmptyState title={t("att.none")} description={t("att.noneHint")} /> : null}
            <ul className="divide-y divide-line">
              {attention.slice(0, SHOWN).map((item) => {
                const Icon = ICON[item.kind];
                return (
                  <li key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 hover:bg-surface-2">
                    <Icon size={17} className={cn("shrink-0", item.urgency === 0 ? "text-danger" : item.urgency === 1 ? "text-warn" : "text-muted")} aria-label={t(`att.kind.${item.kind}`)} />
                    <Link href={item.href} className="min-w-0 flex-1 basis-52">
                      <span className="block truncate text-[14px] font-medium">{item.source ? alertText(item.title, item.source, locale, t) : item.title}</span>
                      <span className="block truncate text-[13px] text-muted">{[t(item.reason, item.values), item.context].filter(Boolean).join(", ")}</span>
                    </Link>
                    {item.since ? <Elapsed since={item.since} className="figure text-[13px] text-muted" /> : null}
                    {item.alertId && hasPermission(user.role, "alert:manage") ? <AlertActions id={item.alertId} status="firing" compact /> : null}
                  </li>
                );
              })}
            </ul>
          </Panel>

          {deck.running.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("deck.running")} />
              <ul className="divide-y divide-line">
                {deck.running.map((run) => {
                  const done = run.steps.filter((step) => step.done).length;
                  return (
                    <li key={run.id}>
                      <Link href={`/runbooks/${run.slug}`} className="row">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium">{run.title}</span>
                          <span className="block text-[13px] text-muted">
                            {run.startedByName ? `${run.startedByName}, ` : ""}
                            <Time value={run.startedAt} style="relative" />
                          </span>
                        </span>
                        <Meter value={run.steps.length ? done / run.steps.length : 0} label={t("rb.stepCount", { count: run.steps.length })} className="w-28 shrink-0" />
                        <span className="figure w-12 text-right text-[13px]">
                          {done}/{run.steps.length}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ) : null}

          {open.has("services") && catalogue && catalogue.services.length + alerts.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("svcs.health")} action={more("/services")} />
              <div className="p-4">
                <ServiceBoard tiles={serviceTiles(catalogue.services.map((row) => ({ ...row.service, status: row.health.status })), alerts)} locale={locale} t={t} />
              </div>
            </Panel>
          ) : null}
          {fresh ? null : checklist}
        </div>

        <aside className="space-y-4">
          {panel(
            "oncall", t("oc.now"), t("oc.none"),
            duty.map(({ schedule, current }) => {
              const who = current ? person(current.userId) : undefined;
              return (
                <li key={schedule.id} className="row">
                  {who ? <Avatar name={who.name} accent={who.accent} size={30} /> : <CircleAlert size={20} className="mx-1 shrink-0 text-danger" aria-hidden />}
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[14px] font-medium", !who && "text-danger")}>{who?.name ?? t("oc.nobody")}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {schedule.name}
                      {current ? (
                        <>
                          , {t("ch.until")} <Time value={current.end} />
                        </>
                      ) : null}
                    </span>
                  </span>
                </li>
              );
            }),
          )}
          {panel(
            "changes", t("deck.changes"), t("deck.noChanges"),
            deck.changes.map((change) => (
              <li key={change.id}>
                <Link href={`/changes/${change.id}`} className="row">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{change.title}</span>
                    <Time value={change.plannedStart} className="block text-[13px] text-muted" />
                  </span>
                  <Chip className={CHANGE_STATUS[change.status]}>{t(`ch.status.${change.status}`)}</Chip>
                </Link>
              </li>
            )),
          )}
          {panel(
            "deployments", t("deck.deployments"), t("dep.none"),
            deployments.map((row) => (
              <li key={row.id}>
                <Link href={`/deployments?service=${row.serviceSlug}`} className="row">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{row.serviceName}</span>
                    <span className="block truncate text-[13px] text-muted">
                      <span className="figure">{row.version}</span>, {t(`env.${row.environment}`)}, <Time value={row.startedAt} style="relative" />
                    </span>
                  </span>
                  {row.status === "succeeded" ? null : <DeploymentStatusChip status={row.status} t={t} />}
                </Link>
              </li>
            )),
          )}
          {panel(
            "tasks", t("deck.tasks"), t("deck.noTasks"),
            deck.tasks.map((task) => (
              <li key={task.id}>
                <Link href={`/tasks?open=${task.id}`} className="row">
                  <span className="figure w-6 text-[13px] text-muted">{task.priority.toUpperCase()}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{task.title}</span>
                  {task.dueAt ? <Time value={task.dueAt} style="relative" className={cn("text-[13px]", task.dueAt < now ? "text-danger" : "text-muted")} /> : null}
                </Link>
              </li>
            )),
          )}
        </aside>
      </div>
    </div>
  );
}
