import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { EditService, ServiceHealth } from "@/components/service-manager";
import { Elapsed, Time } from "@/components/time";
import { Chip, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { getServiceOps } from "@/lib/ops/queries";
import { getService } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { sectionsFor } from "@/lib/settings";
import { ALERT_SEVERITY, ALERT_STATUS, CHANGE_STATUS, INCIDENT_STATUS, RUNBOOK_STATUS, SEVERITY } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSection("services");
  const data = await getService((await params).slug);
  return { title: data?.service.name };
}

const ROW = "flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[14.5px] hover:bg-surface-2";

export default async function ServicePage({ params }: Props) {
  const [{ t }, { slug }, user] = await Promise.all([getI18n(), params, requireSection("services")]);
  const data = await getService(slug);
  if (!data) notFound();
  const { service } = data;
  const [ops, open] = await Promise.all([getServiceOps(service.id), sectionsFor(user.role)]);
  const canEdit = canWrite(user);
  const links = (["dashboardUrl", "logsUrl", "repoUrl"] as const).flatMap((key) => (service[key] ? [{ key, url: service[key] }] : []));
  const empty = (text: string) => <p className="px-4 py-4 text-[14px] text-muted">{text}</p>;

  return (
    <div className="space-y-4">
      <BackLink href="/services">{t("nav.services")}</BackLink>
      <PageHeader
        title={service.name}
        description={service.description}
        actions={
          <>
            {open.has("incidents") && canWrite(user, "incident:command") ? (
              <Link href={`/incidents/new?service=${service.slug}`} className="btn btn-danger">
                {t("inc.declare")}
              </Link>
            ) : null}
            {canEdit ? <EditService service={service} canDelete={canWrite(user, "content:delete")} /> : null}
          </>
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_330px]">
        <div className="space-y-4">
          {open.has("alerts") ? (
            <Panel as="section">
              <PanelHeader title={t("nav.alerts")} />
              {ops.alerts.length === 0 ? empty(t("svcs.noAlerts")) : null}
              <ul className="divide-y divide-line">
                {ops.alerts.map((alert) => (
                  <li key={alert.id}>
                    <Link href={`/alerts?focus=${alert.id}`} className={ROW}>
                      <Chip className={ALERT_SEVERITY[alert.severity]}>{t(`al.sev.${alert.severity}`)}</Chip>
                      <span className="min-w-0 flex-1 truncate">{alert.title}</span>
                      <Chip className={ALERT_STATUS[alert.status]}>{t(`al.status.${alert.status}`)}</Chip>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {open.has("runbooks") ? (
            <Panel as="section">
              <PanelHeader title={t("nav.runbooks")} />
              {data.runbooks.length === 0 ? empty(t("svcs.noRunbooks")) : null}
              <ul className="divide-y divide-line">
                {data.runbooks.map((runbook) => (
                  <li key={runbook.id}>
                    <Link href={`/runbooks/${runbook.slug}`} className={ROW}>
                      <span className="min-w-0 flex-1 truncate">{runbook.title}</span>
                      <span className="figure text-[13.5px] text-muted">{t("rb.minutes", { count: runbook.estimatedMinutes })}</span>
                      {runbook.status !== "published" ? <Chip className={RUNBOOK_STATUS[runbook.status].className}>{t(`rb.status.${runbook.status}`)}</Chip> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {open.has("incidents") ? (
            <Panel as="section">
              <PanelHeader title={t("nav.incidents")} />
              {data.incidents.length === 0 ? empty(t("svcs.noIncidents")) : null}
              <ul className="divide-y divide-line">
                {data.incidents.map((incident) => (
                  <li key={incident.id}>
                    <Link href={`/incidents/${incident.id}`} className={ROW}>
                      <Chip className={SEVERITY[incident.severity].className}>{SEVERITY[incident.severity].label}</Chip>
                      <span className="min-w-0 flex-1 truncate">{incident.title}</span>
                      <span className={INCIDENT_STATUS[incident.status].text}>{t(`status.${incident.status}`)}</span>
                      <Elapsed since={incident.detectedAt} until={incident.resolvedAt} className="figure w-20 text-right text-[13.5px]" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
        <aside className="space-y-4">
          <Panel as="section" className="space-y-3 p-4">
            <h2 className="label">{t("svcs.health")}</h2>
            <ServiceHealth id={service.id} status={service.status} editable={canEdit || canWrite(user, "incident:command")} />
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-line pt-3 text-[14px]">
              <dt className="label">{t("svcs.field.tier")}</dt>
              <dd>{t(`tier.${service.tier}`)}</dd>
              <dt className="label">{t("svcs.field.team")}</dt>
              <dd>{service.ownerTeam || "–"}</dd>
              <dt className="label">{t("svcs.field.channel")}</dt>
              <dd>{service.channel || "–"}</dd>
            </dl>
            {links.length > 0 ? (
              <ul className="space-y-1.5 border-t border-line pt-3 text-[14.5px]">
                {links.map((link) => (
                  <li key={link.key}>
                    <a href={link.url} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1.5">
                      {t(`svcs.field.${link.key}`)} <ExternalLink size={13} />
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>
          {open.has("changes") && ops.changes.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("nav.changes")} />
              <ul className="divide-y divide-line">
                {ops.changes.map((change) => (
                  <li key={change.id}>
                    <Link href={`/changes/${change.id}`} className="block px-4 py-2.5 text-[14px] hover:bg-surface-2">
                      <span className="block truncate">{change.title}</span>
                      <span className="mt-1 flex items-center gap-2 text-[13px] text-muted">
                        <Chip className={CHANGE_STATUS[change.status]}>{t(`ch.status.${change.status}`)}</Chip> <Time value={change.plannedStart} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
