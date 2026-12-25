import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { LineChart } from "@/components/line-chart";
import { MonitorActions } from "@/components/monitor-manager";
import { MonitorStateChip } from "@/components/monitor-state";
import { SectionLink } from "@/components/section-link";
import { Elapsed, Time } from "@/components/time";
import { Facts, PageHeader, Panel, PanelHeader, Readouts } from "@/components/ui";
import { UptimeBars, sumUptime } from "@/components/uptime-bars";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listAssetOptions } from "@/lib/ops/assets";
import { DEFAULT_CERT_WARN_DAYS, certSeverity, daysLeft, formatPercent } from "@/lib/ops/monitor-rules";
import { getMonitor, monitorHistory, uptimeByDay } from "@/lib/ops/monitors";
import { listSlos } from "@/lib/ops/slos";
import { listServiceOptions } from "@/lib/queries";
import { localizeDetail } from "@/lib/record-texts";
import { hasPermission } from "@/lib/rbac";
import { formatInZone } from "@/lib/time";
import { cn, formatSeconds, isId } from "@/lib/utils";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ range?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSection("monitors");
  const id = Number((await params).id);
  return { title: isId(id) ? (await getMonitor(id))?.name : undefined };
}

const RANGES = { "24h": 24, "7d": 168, "14d": 336 } as const;
const DAYS = 90;

export default async function MonitorPage({ params, searchParams }: Props) {
  const [{ t, locale }, user, { id: raw }, { range: wanted }] = await Promise.all([getI18n(), requireSection("monitors"), params, searchParams]);
  const id = Number(raw);
  const monitor = isId(id) ? await getMonitor(id) : null;
  if (!monitor) notFound();
  const range = (Object.keys(RANGES) as (keyof typeof RANGES)[]).find((key) => key === wanted) ?? "24h";
  const canManage = hasPermission(user.role, "monitor:manage");
  const [history, uptime, slos, services, assets] = await Promise.all([
    monitorHistory(id, RANGES[range]),
    uptimeByDay(DAYS, user.timezone),
    monitor.serviceId ? listSlos({ serviceId: monitor.serviceId }) : [],
    canManage ? listServiceOptions() : [],
    canManage ? listAssetOptions() : [],
  ]);
  const days = uptime.get(id) ?? [];
  const heartbeat = monitor.kind === "heartbeat";
  const severity = certSeverity(monitor.certExpiresAt, monitor.config.certWarnDays ?? DEFAULT_CERT_WARN_DAYS);
  const linked = slos.filter((slo) => slo.monitorId === id);

  return (
    <div className="space-y-4">
      <BackLink href="/monitors">{t("nav.monitors")}</BackLink>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {monitor.name} <MonitorStateChip monitor={monitor} t={t} />
          </span>
        }
        description={heartbeat ? t("mon.kind.heartbeat.hint") : <span className="figure">{monitor.target}</span>}
        actions={<MonitorActions monitor={monitor} services={services} assets={assets} canManage={canManage} canCheck={hasPermission(user.role, "alert:manage")} />}
      />
      {monitor.active && monitor.state === "down" ? (
        <p role="status" className="rounded-control border border-fire/50 bg-fire/12 px-4 py-2.5 text-[14px] text-danger">
          {monitor.lastError ? localizeDetail(monitor.lastError, locale, t) : t("mon.state.down")}
        </p>
      ) : null}
      <Readouts
        items={[
          { label: t("mon.inState"), value: monitor.active ? <Elapsed since={monitor.stateSince} /> : "–" },
          { label: t("mon.uptimeDays", { count: 30 }), value: formatPercent(sumUptime(days.slice(-30)), 3) },
          ...(heartbeat ? [] : [{ label: t("mon.latency"), value: monitor.lastLatencyMs === null ? "–" : `${monitor.lastLatencyMs} ms` }]),
          { label: t("mon.lastCheck"), value: <Time value={monitor.lastCheckAt} style="relative" /> },
          ...(monitor.certExpiresAt ? [{ label: t("mon.certLeft"), value: t("oc.days", { count: daysLeft(monitor.certExpiresAt) }), tone: severity === "critical" ? ("danger" as const) : severity ? ("warn" as const) : ("default" as const) }] : []),
        ]}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_330px]">
        <div className="space-y-4">
          {heartbeat ? null : (
            <Panel as="section">
              <LineChart
                title={t("mon.latencyMedian")}
                unit="ms"
                badLabel={t("mon.failed")}
                points={history.points.map((point) => ({ label: formatInZone(point.at, user.timezone), value: point.median, bad: point.failed }))}
                action={
                  <span className="flex gap-1">
                    {Object.keys(RANGES).map((key) => (
                      <Link key={key} href={`/monitors/${id}?range=${key}`} scroll={false} aria-current={key === range ? "true" : undefined} className={cn("btn btn-sm px-2", key === range ? "bg-surface-2 text-ink" : "text-muted hover:text-ink")}>
                        {key}
                      </Link>
                    ))}
                  </span>
                }
              />
            </Panel>
          )}
          <Panel as="section" className="p-4">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-[14px]">{t("mon.lastDays", { count: DAYS })}</h2>
              <span className="reading text-[20px]">{formatPercent(sumUptime(days), 3)}</span>
            </div>
            {days.length > 0 ? <UptimeBars days={days} label={t("mon.uptimeDays", { count: DAYS })} empty={t("mon.noData")} className="h-9" /> : <p className="text-[14px] text-muted">{t("chart.noData")}</p>}
          </Panel>
          <Panel as="section">
            <PanelHeader title={t("mon.recent")} />
            <table data-fold className="table">
              <thead>
                <tr>
                  <th className="w-40">{t("mon.time")}</th>
                  <th className="w-28">{t("mon.result")}</th>
                  <th className="extra w-28 text-right!">{t("mon.latency")}</th>
                  <th>{t("common.details")}</th>
                </tr>
              </thead>
              <tbody>
                {history.checks.map((check) => (
                  <tr key={check.id}>
                    <td className="figure text-[13px]">
                      <Time value={check.at} />
                    </td>
                    <td className={check.ok ? "text-ok" : "text-danger"}>{t(check.ok ? "mon.passed" : "mon.failed")}</td>
                    <td className="extra figure text-right">{check.latencyMs === null ? "–" : `${check.latencyMs} ms`}</td>
                    <td className="break-words text-[13px] text-muted">{check.detail ? localizeDetail(check.detail, locale, t) : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {history.checks.length === 0 ? <p className="px-4 py-5 text-[14px] text-muted">{t("chart.noData")}</p> : null}
          </Panel>
        </div>
        <aside className="space-y-4">
          <Panel as="section" className="p-4">
            <Facts
              items={[
                [t("mon.kind"), t(`mon.kind.${monitor.kind}`)],
                [t("common.service"), monitor.serviceSlug ? <SectionLink href={`/services/${monitor.serviceSlug}`} className="link">{monitor.serviceName}</SectionLink> : null],
                [t("mon.asset"), monitor.assetId ? <SectionLink href={`/assets/${monitor.assetId}`} className="link">{monitor.assetName}</SectionLink> : null],
                [t(heartbeat ? "mon.period" : "mon.interval"), formatSeconds(monitor.intervalSeconds)],
                [t("mon.severity"), t(`al.sev.${monitor.severity}`)],
                [t("mon.failures"), heartbeat ? null : monitor.failuresToAlert],
                [t("mon.expectStatus"), monitor.config.expectStatus],
                [t("mon.keyword"), monitor.config.keyword],
                [t("mon.dnsExpect"), monitor.config.dnsExpect],
                [t("mon.certIssuer"), monitor.certIssuer],
                [t("mon.certUntil"), monitor.certExpiresAt ? <Time key="cert" value={monitor.certExpiresAt} style="date" /> : null],
              ]}
            />
          </Panel>
          {linked.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("nav.slos")} />
              <ul className="divide-y divide-line">
                {linked.map((slo) => (
                  <li key={slo.id}>
                    <SectionLink href={`/slos/${slo.id}`} className="row justify-between text-[14px]">
                      <span className="truncate">{slo.name}</span>
                      <span className="figure">{formatPercent(slo.status.sli, 3)}</span>
                    </SectionLink>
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
