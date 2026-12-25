import type { Metadata } from "next";
import Link from "next/link";
import { FilterBar } from "@/components/filter-bar";
import { NewMonitor } from "@/components/monitor-manager";
import { MonitorStateChip } from "@/components/monitor-state";
import { SectionLink } from "@/components/section-link";
import { Time } from "@/components/time";
import { EmptyState, PageHeader, Panel, PanelHeader, Readouts } from "@/components/ui";
import { UptimeBars, sumUptime } from "@/components/uptime-bars";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listAssetOptions } from "@/lib/ops/assets";
import { DEFAULT_CERT_WARN_DAYS, certSeverity, daysLeft, formatPercent } from "@/lib/ops/monitor-rules";
import { listCertificates, listMonitors, uptimeByDay } from "@/lib/ops/monitors";
import { MONITOR_KINDS } from "@/lib/ops/options";
import { listServiceOptions } from "@/lib/queries";
import { localizeDetail } from "@/lib/record-texts";
import { hasPermission } from "@/lib/rbac";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.monitors") };
}

const DAYS = 30;
const STATES = ["down", "up", "pending", "paused"] as const;

export default async function MonitorsPage({ searchParams }: { searchParams: Promise<{ q?: string; state?: string; kind?: string }> }) {
  const [{ t, locale }, user, params] = await Promise.all([getI18n(), requireSection("monitors"), searchParams]);
  const canManage = hasPermission(user.role, "monitor:manage");
  const [monitors, uptime, certificates, services, assets] = await Promise.all([listMonitors(), uptimeByDay(DAYS, user.timezone), listCertificates(), canManage ? listServiceOptions() : [], canManage ? listAssetOptions() : []]);
  const stateOf = (monitor: (typeof monitors)[number]) => (monitor.active ? monitor.state : "paused");
  const q = params.q?.trim().toLowerCase() ?? "";
  const rows = monitors.filter((monitor) => (!q || [monitor.name, monitor.target, monitor.serviceName].some((text) => text?.toLowerCase().includes(q))) && (!params.state || params.state === "all" || stateOf(monitor) === params.state) && (!params.kind || params.kind === "all" || monitor.kind === params.kind));
  const count = (state: string) => monitors.filter((monitor) => stateOf(monitor) === state).length;
  const soon = certificates.filter((row) => certSeverity(row.certExpiresAt, row.config.certWarnDays ?? DEFAULT_CERT_WARN_DAYS)).length;

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.monitors")} description={t("mon.description")} actions={canManage ? <NewMonitor services={services} assets={assets} /> : null} />
      {monitors.length === 0 ? (
        <Panel>
          <EmptyState title={t("mon.none")} description={t("mon.noneHint")} />
        </Panel>
      ) : (
        <>
          <Readouts
            items={[
              { label: t("mon.state.down"), value: count("down"), tone: count("down") > 0 ? "danger" : "default", href: "/monitors?state=down" },
              { label: t("mon.state.up"), value: count("up"), href: "/monitors?state=up" },
              { label: t("mon.uptimeDays", { count: DAYS }), value: formatPercent(sumUptime([...uptime.values()].flat())) },
              { label: t("mon.certSoon"), value: soon, tone: soon > 0 ? "warn" : "default" },
            ]}
          />
          <FilterBar
            placeholder={t("mon.search")}
            filters={[
              { key: "state", label: t("common.status"), options: [{ value: "all", label: t("common.status") }, ...STATES.map((value) => ({ value, label: t(`mon.state.${value}`) }))] },
              { key: "kind", label: t("mon.kind"), options: [{ value: "all", label: t("mon.kind") }, ...MONITOR_KINDS.map((value) => ({ value, label: t(`mon.kind.${value}`) }))] },
            ]}
          />
          <Panel className="overflow-x-auto">
            {rows.length === 0 ? <EmptyState title={t("common.noResults")} description={t("common.noResultsHint")} /> : (
              <table data-fold className="table md:min-w-[920px]">
                <thead>
                  <tr>
                    <th>{t("common.name")}</th>
                    <th className="w-28">{t("common.status")}</th>
                    <th className="extra w-40">{t("common.service")}</th>
                    <th className="extra w-64">{t("mon.lastDays", { count: DAYS })}</th>
                    <th className="w-24 text-right!">{t("mon.uptime")}</th>
                    <th className="extra w-24 text-right!">{t("mon.latency")}</th>
                    <th className="extra w-32 text-right!">{t("mon.lastCheck")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((monitor) => {
                    const days = uptime.get(monitor.id) ?? [];
                    return (
                      <tr key={monitor.id}>
                        <td className="max-w-0">
                          <Link href={`/monitors/${monitor.id}`} className="block truncate font-medium hover:underline">
                            {monitor.name}
                          </Link>
                          <span className={cn("block truncate text-[13px]", monitor.active && monitor.lastError ? (monitor.state === "down" ? "text-danger" : "text-warn") : "text-muted")}>{monitor.active && monitor.lastError ? localizeDetail(monitor.lastError, locale, t) : monitor.kind === "heartbeat" ? t("mon.kind.heartbeat") : monitor.target}</span>
                        </td>
                        <td>
                          <MonitorStateChip monitor={monitor} t={t} />
                        </td>
                        <td className="extra">{monitor.serviceSlug ? <SectionLink href={`/services/${monitor.serviceSlug}`} className="hover:underline">{monitor.serviceName}</SectionLink> : <span className="text-muted">–</span>}</td>
                        <td className="extra">{days.length > 0 ? <UptimeBars days={days} label={t("mon.uptimeDays", { count: DAYS })} empty={t("mon.noData")} /> : <span className="text-muted">–</span>}</td>
                        <td className="figure text-right">{formatPercent(sumUptime(days))}</td>
                        <td className="extra figure text-right">{monitor.lastLatencyMs === null ? "–" : `${monitor.lastLatencyMs} ms`}</td>
                        <td className="extra text-right text-[13px] text-muted">
                          <Time value={monitor.lastCheckAt} style="relative" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Panel>
          {certificates.length > 0 ? (
            <Panel as="section" className="overflow-x-auto">
              <PanelHeader title={t("mon.certificates")} subtitle={t("mon.certificatesHint")} />
              <table data-fold className="table">
                <thead>
                  <tr>
                    <th>{t("common.name")}</th>
                    <th className="extra">{t("mon.certIssuer")}</th>
                    <th>{t("mon.certUntil")}</th>
                    <th className="text-right!">{t("mon.certLeft")}</th>
                  </tr>
                </thead>
                <tbody>
                  {certificates.map((row) => {
                    const severity = certSeverity(row.certExpiresAt, row.config.certWarnDays ?? DEFAULT_CERT_WARN_DAYS);
                    return (
                      <tr key={row.id}>
                        <td>
                          <Link href={`/monitors/${row.id}`} className="font-medium hover:underline">
                            {row.name}
                          </Link>
                        </td>
                        <td className="extra text-muted">{row.certIssuer ?? "–"}</td>
                        <td>
                          <Time value={row.certExpiresAt} style="date" />
                        </td>
                        <td className={cn("figure text-right", severity === "critical" ? "text-danger" : severity === "warning" ? "text-warn" : "")}>{t("oc.days", { count: daysLeft(row.certExpiresAt!) })}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Panel>
          ) : null}
        </>
      )}
    </div>
  );
}
