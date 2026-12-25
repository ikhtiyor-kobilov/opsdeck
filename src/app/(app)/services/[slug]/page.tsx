import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, CircleAlert, ExternalLink, X } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { BackupHealthChip } from "@/components/backup-health";
import { DeploymentTable } from "@/components/deployment-list";
import { MonitorStateChip } from "@/components/monitor-state";
import { SectionLink } from "@/components/section-link";
import { EditService, ServiceHealth } from "@/components/service-manager";
import { ServiceState } from "@/components/service-state";
import { BudgetMeter } from "@/components/slo-state";
import { Elapsed, Time } from "@/components/time";
import { Chip, Facts, Meter, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { UptimeBars, sumUptime } from "@/components/uptime-bars";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listAssets } from "@/lib/ops/assets";
import { listBackupJobs } from "@/lib/ops/backups";
import { loadCatalogue } from "@/lib/ops/catalogue";
import { listDeployments } from "@/lib/ops/deployments";
import { SCORECARD, dependentsOf } from "@/lib/ops/health";
import { formatPercent } from "@/lib/ops/monitor-rules";
import { listMonitors, uptimeByDay } from "@/lib/ops/monitors";
import { loadScheduleOptions, onCallNow } from "@/lib/ops/oncall-store";
import { alertText } from "@/lib/ops/service-board";
import { getServiceOps, listMemberOptions } from "@/lib/ops/queries";
import { listSlos } from "@/lib/ops/slos";
import { getService } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { sectionsFor } from "@/lib/settings";
import type { SectionKey } from "@/lib/sections";
import { ALERT_SEVERITY, ALERT_STATUS, CHANGE_STATUS, INCIDENT_STATUS, RUNBOOK_STATUS, SEVERITY, cn } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSection("services");
  const data = await getService((await params).slug);
  return { title: data?.service.name };
}

const DAYS = 30;

export default async function ServicePage({ params }: Props) {
  const [{ t, locale }, { slug }, user] = await Promise.all([getI18n(), params, requireSection("services")]);
  const data = await getService(slug);
  if (!data) notFound();
  const { service } = data;
  const open = await sectionsFor(user.role);
  const when = <T,>(section: SectionKey, query: () => Promise<T[]>): Promise<T[]> => (open.has(section) ? query() : Promise.resolve([]));
  const [ops, catalogue, monitors, uptime, slos, deployments, backups, machines, duty, members, schedules] = await Promise.all([
    getServiceOps(service.id),
    loadCatalogue(),
    when("monitors", () => listMonitors({ serviceId: service.id })),
    uptimeByDay(DAYS, user.timezone),
    when("slos", () => listSlos({ serviceId: service.id })),
    when("deployments", () => listDeployments({ serviceId: service.id, limit: 5 })),
    when("backups", () => listBackupJobs({ serviceId: service.id })),
    when("assets", () => listAssets({ serviceId: service.id })),
    service.scheduleId ? onCallNow(new Date(), service.scheduleId) : [],
    listMemberOptions(),
    loadScheduleOptions(),
  ]);
  const row = catalogue.services.find((entry) => entry.service.id === service.id)!;
  const byId = new Map(catalogue.services.map((entry) => [entry.service.id, entry]));
  const needs = catalogue.edges.filter((edge) => edge.serviceId === service.id).flatMap((edge) => byId.get(edge.dependsOnId) ?? []);
  const affected = dependentsOf(service.id, catalogue.edges).flatMap((id) => byId.get(id) ?? []);
  const cause = row.cause ? byId.get(row.cause) : undefined;
  const canEdit = canWrite(user);
  const links = (["dashboardUrl", "logsUrl", "repoUrl"] as const).flatMap((key) => (service[key] ? [{ key, url: service[key] }] : []));
  const onDuty = duty[0]?.current ? members.find((member) => member.id === duty[0]!.current!.userId)?.name : null;
  const empty = (text: string) => <p className="px-4 py-4 text-[14px] text-muted">{text}</p>;
  const panel = (section: SectionKey, count: number, none: string, children: ReactNode, action?: ReactNode) =>
    open.has(section) ? (
      <Panel as="section">
        <PanelHeader title={t(`nav.${section}`)} action={action} />
        {count === 0 ? empty(none) : children}
      </Panel>
    ) : null;
  const list = (items: ReactNode) => <ul className="divide-y divide-line">{items}</ul>;
  const neighbours = (rows: typeof needs) =>
    list(
      rows.map((entry) => (
        <li key={entry.service.id}>
          <Link href={`/services/${entry.service.slug}`} className="row justify-between text-[14px]">
            <span className="truncate">{entry.service.name}</span>
            <ServiceState health={entry.health} t={t} withReason={false} />
          </Link>
        </li>
      )),
    );

  return (
    <div className="space-y-4">
      <BackLink href="/services">{t("nav.services")}</BackLink>
      <PageHeader
        title={service.name}
        description={service.description}
        actions={
          <>
            {links.map((link) => (
              <a key={link.key} href={link.url} target="_blank" rel="noreferrer" className="btn btn-ghost">
                {t(`svcs.field.${link.key}`)} <ExternalLink size={14} />
              </a>
            ))}
            {open.has("incidents") && canWrite(user, "incident:command") ? (
              <Link href={`/incidents/new?service=${service.slug}`} className="btn btn-danger">
                {t("inc.declare")}
              </Link>
            ) : null}
            {canEdit ? <EditService service={service} dependsOn={needs.map((entry) => entry.service.id)} services={catalogue.services.filter((entry) => entry.service.id !== service.id).map((entry) => ({ id: entry.service.id, name: entry.service.name }))} schedules={schedules} canDelete={canWrite(user, "content:delete")} /> : null}
          </>
        }
      />
      {cause && row.health.status !== "operational" ? (
        <p className="flex items-center gap-2.5 rounded-control border border-fire/50 bg-fire/12 px-4 py-2.5 text-[14px]">
          <CircleAlert size={16} className="shrink-0 text-danger" />
          <span>
            {t("svcs.causeHint")}{" "}
            <Link href={`/services/${cause.service.slug}`} className="link">
              {cause.service.name}
            </Link>
          </span>
        </p>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {ops.alerts.length > 0
            ? panel(
                "alerts", ops.alerts.length, "",
                list(
                  ops.alerts.map((alert) => (
                    <li key={alert.id}>
                      <Link href={`/alerts?focus=${alert.id}`} className="row text-[14px]">
                        <Chip className={ALERT_SEVERITY[alert.severity]}>{t(`al.sev.${alert.severity}`)}</Chip>
                        <span className="min-w-0 flex-1 truncate">{alertText(alert.title, alert.source, locale, t)}</span>
                        <Chip className={ALERT_STATUS[alert.status]}>{t(`al.status.${alert.status}`)}</Chip>
                      </Link>
                    </li>
                  )),
                ),
              )
            : null}
          {panel(
            "monitors", monitors.length, t("svcs.noMonitors"),
            list(
              monitors.map((monitor) => {
                const days = uptime.get(monitor.id) ?? [];
                return (
                  <li key={monitor.id}>
                    <Link href={`/monitors/${monitor.id}`} className="row flex-wrap text-[14px]">
                      <span className="min-w-0 flex-1 basis-40 truncate">{monitor.name}</span>
                      {days.length > 0 ? <UptimeBars days={days} label={t("mon.uptimeDays", { count: DAYS })} empty={t("mon.noData")} className="w-52 max-sm:hidden" /> : null}
                      <span className="figure w-16 text-right">{formatPercent(sumUptime(days))}</span>
                      <MonitorStateChip monitor={monitor} t={t} />
                    </Link>
                  </li>
                );
              }),
            ),
          )}
          {panel(
            "slos", slos.length, t("svcs.noSlos"),
            list(
              slos.map((slo) => (
                <li key={slo.id}>
                  <Link href={`/slos/${slo.id}`} className="row flex-wrap text-[14px]">
                    <span className="min-w-0 flex-1 basis-40 truncate">{slo.name}</span>
                    <span className="figure text-muted">
                      {formatPercent(slo.status.sli, 3)} / {slo.target}%
                    </span>
                    <span className="w-44">
                      <BudgetMeter left={slo.status.budgetLeft} label={t("slo.budgetLeft")} />
                    </span>
                  </Link>
                </li>
              )),
            ),
          )}
          {panel("deployments", deployments.length, t("dep.none"), <DeploymentTable rows={deployments} t={t} editable={false} withService={false} />, <Link href={`/deployments?service=${service.slug}`} className="btn btn-ghost btn-sm">{t("common.viewAll")}</Link>)}
          {panel(
            "incidents", data.incidents.length, t("svcs.noIncidents"),
            list(
              data.incidents.map((incident) => (
                <li key={incident.id}>
                  <Link href={`/incidents/${incident.id}`} className="row text-[14px]">
                    <Chip className={SEVERITY[incident.severity].className}>{SEVERITY[incident.severity].label}</Chip>
                    <span className="min-w-0 flex-1 truncate">{incident.title}</span>
                    <span className={INCIDENT_STATUS[incident.status].text}>{t(`status.${incident.status}`)}</span>
                    <Elapsed since={incident.detectedAt} until={incident.resolvedAt} className="figure w-20 text-right text-[13px] max-sm:hidden" />
                  </Link>
                </li>
              )),
            ),
          )}
          {panel(
            "runbooks", data.runbooks.length, t("svcs.noRunbooks"),
            list(
              data.runbooks.map((runbook) => (
                <li key={runbook.id}>
                  <Link href={`/runbooks/${runbook.slug}`} className="row text-[14px]">
                    <span className="min-w-0 flex-1 truncate">{runbook.title}</span>
                    <span className="text-[13px] text-muted">{t("rb.minutes", { count: runbook.estimatedMinutes })}</span>
                    {runbook.status !== "published" ? <Chip className={RUNBOOK_STATUS[runbook.status].className}>{t(`rb.status.${runbook.status}`)}</Chip> : null}
                  </Link>
                </li>
              )),
            ),
          )}
        </div>
        <aside className="space-y-4">
          <Panel as="section" className="space-y-4 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="label">{t("svcs.health")}</h2>
              <ServiceState health={row.health} t={t} />
            </div>
            <Facts
              className="border-t border-line pt-4"
              items={[
                [t("oc.now"), service.scheduleId ? <SectionLink key="duty" href="/oncall" className={onDuty ? "link" : "link text-danger"}>{onDuty ?? t("oc.nobody")}</SectionLink> : null],
                [t("svcs.field.team"), service.ownerTeam],
                [t("svcs.field.channel"), service.channel],
                [t("svcs.field.tier"), t(`tier.${service.tier}`)],
              ]}
            />
            <details className="border-t border-line pt-3">
              <summary className="label cursor-pointer">{t("svcs.declared")}</summary>
              <p className="mb-2 mt-1.5 text-[13px] text-muted">{t("svcs.declaredHint")}</p>
              <ServiceHealth id={service.id} status={service.status} editable={canEdit || canWrite(user, "incident:command")} />
            </details>
          </Panel>
          <Panel as="section">
            <PanelHeader title={t("svcs.readiness")} action={<span className="figure text-[14px]">{row.card.percent}%</span>} />
            <div className="space-y-3 p-4">
              <Meter value={row.card.percent / 100} tone={row.card.percent < 50 ? "warn" : undefined} label={t("svcs.readiness")} />
              <ul className="grid gap-1.5 text-[14px]">
                {SCORECARD.map((key) => {
                  const passed = row.card.passed.includes(key);
                  return (
                    <li key={key} className={cn("flex items-center gap-2", !passed && "text-muted")}>
                      {passed ? <Check size={15} className="shrink-0 text-ok" aria-hidden /> : <X size={15} className="shrink-0 text-warn" aria-hidden />}
                      {t(passed ? `svcs.check.${key}` : `svcs.missing.${key}`)}
                    </li>
                  );
                })}
              </ul>
            </div>
          </Panel>
          <Panel as="section">
            <PanelHeader title={t("svcs.dependsOn")} />
            {needs.length === 0 ? empty(t("svcs.noDepends")) : neighbours(needs)}
          </Panel>
          {affected.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("svcs.blast")} subtitle={t("svcs.blastHint")} />
              {neighbours(affected)}
            </Panel>
          ) : null}
          {open.has("changes") && ops.changes.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("nav.changes")} />
              {list(
                ops.changes.map((change) => (
                  <li key={change.id}>
                    <Link href={`/changes/${change.id}`} className="row flex-wrap text-[14px]">
                      <span className="min-w-0 flex-1 basis-full truncate">{change.title}</span>
                      <Chip className={CHANGE_STATUS[change.status]}>{t(`ch.status.${change.status}`)}</Chip>
                      <Time value={change.plannedStart} className="text-[13px] text-muted" />
                    </Link>
                  </li>
                )),
              )}
            </Panel>
          ) : null}
          {backups.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("nav.backups")} />
              {list(
                backups.map((job) => (
                  <li key={job.id}>
                    <Link href={`/backups?open=${job.id}#backup-${job.id}`} className="row justify-between text-[14px]">
                      <span className="truncate">{job.name}</span>
                      <BackupHealthChip health={job.health} active={job.active} t={t} />
                    </Link>
                  </li>
                )),
              )}
            </Panel>
          ) : null}
          {machines.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("nav.assets")} />
              {list(
                machines.map((asset) => (
                  <li key={asset.id}>
                    <Link href={`/assets/${asset.id}`} className="row justify-between text-[14px]">
                      <span className="figure truncate">{asset.name}</span>
                      <span className={cn("text-[13px]", asset.issues.length ? "text-warn" : "text-muted")}>{asset.issues.length ? t(`as.issue.${asset.issues[0]!}`) : t(`as.kind.${asset.kind}`)}</span>
                    </Link>
                  </li>
                )),
              )}
            </Panel>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
