import type { Metadata } from "next";
import Link from "next/link";
import { DayBars } from "@/components/day-bars";
import { PrintButton } from "@/components/print-button";
import { SectionLink } from "@/components/section-link";
import { EmptyState, PageHeader, Panel, PanelHeader, Readouts } from "@/components/ui";
import { alertText, sourceName } from "@/lib/ops/service-board";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { getReport } from "@/lib/ops/queries";
import { formatInZone, startOfLocalDay } from "@/lib/time";
import { cn, formatSeconds } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.reports") };
}

const PERIODS = [7, 30, 90];
const percent = (part: number, whole: number) => (whole === 0 ? "–" : `${Math.round((part / whole) * 100)}%`);

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const [{ t, locale }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("reports")]);
  const days = PERIODS.find((value) => String(value) === params.days) ?? 30;
  const now = new Date();
  const from = startOfLocalDay(now, user.timezone, 1 - days);
  const report = await getReport(from, now, user.timezone);
  const { incidents, alerts, runs, changes } = report;
  const label = (day: string) => formatInZone(new Date(`${day}T12:00:00Z`), "UTC", "day", locale);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.reports")}
        description={`${formatInZone(from, user.timezone, "date", locale)} – ${formatInZone(now, user.timezone, "date", locale)}`}
        actions={
          <div className="no-print flex items-center gap-2">
            <nav aria-label={t("rp.period")} className="flex overflow-hidden rounded-control border border-line-strong">
              {PERIODS.map((value) => (
                <Link key={value} href={`/reports?days=${value}`} aria-current={value === days ? "page" : undefined} className={cn("px-3 py-1.5 text-[14px] font-medium", value === days ? "bg-surface-2 text-ink" : "bg-surface hover:bg-surface-2")}>
                  {t("rp.days", { count: value })}
                </Link>
              ))}
            </nav>
            <PrintButton />
          </div>
        }
      />

      <Readouts
        items={[
          { label: t("rp.incidents"), value: incidents.total, hint: t("rp.major", { count: incidents.major }) },
          { label: t("rp.mttr"), value: formatSeconds(incidents.mttr), hint: t("rp.mttrHint") },
          { label: t("rp.alertMtta"), value: formatSeconds(alerts.mtta), hint: t("rp.alertMttaHint") },
          { label: t("rp.escalated"), value: alerts.escalated, hint: t("rp.escalatedHint", { total: alerts.total }), tone: alerts.escalated > 0 ? "warn" : "default" },
          { label: t("rp.runs"), value: runs.total, hint: t("rp.runsHint", { completed: runs.completed, aborted: runs.aborted }) },
          { label: t("rp.changes"), value: percent(changes.completed, changes.total), hint: t("rp.changesHint", { failed: changes.failed, emergency: changes.emergency }), tone: changes.failed > 0 ? "warn" : "default" },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel as="section">
          <DayBars title={t("rp.alertsByDay")} dayLabel={t("rp.day")} data={report.byDay.map((row) => ({ label: label(row.day), value: row.alerts }))} />
        </Panel>
        <Panel as="section">
          <DayBars title={t("rp.incidentsByDay")} dayLabel={t("rp.day")} data={report.byDay.map((row) => ({ label: label(row.day), value: row.incidents }))} />
        </Panel>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel as="section">
          <PanelHeader title={t("rp.noisy")} subtitle={t("rp.noisyHint")} />
          {report.noisy.length === 0 ? (
            <EmptyState title={t("rp.nothing")} />
          ) : (
            <table data-fold className="table">
              <thead>
                <tr>
                  <th>{t("al.alert")}</th>
                  <th className="extra">{t("al.source")}</th>
                  <th className="text-right!">{t("rp.raised")}</th>
                  <th className="text-right!">{t("rp.deliveries")}</th>
                </tr>
              </thead>
              <tbody>
                {report.noisy.map((row) => (
                  <tr key={`${row.source}:${row.title}`}>
                    <td className="font-medium">
                      <SectionLink href={`/alerts?state=all&q=${encodeURIComponent(row.title)}`} className="hover:underline">
                        {alertText(row.title, row.source, locale, t)}
                      </SectionLink>
                    </td>
                    <td className="extra">{sourceName(row.source, t)}</td>
                    <td className="figure text-right text-[14px]">{row.raised}</td>
                    <td className="figure text-right text-[14px] text-muted">{row.deliveries}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel as="section">
          <PanelHeader title={t("rp.byService")} subtitle={t("rp.byServiceHint")} />
          {report.byService.length === 0 ? (
            <EmptyState title={t("rp.nothing")} />
          ) : (
            <table data-fold className="table">
              <thead>
                <tr>
                  <th>{t("common.service")}</th>
                  <th className="text-right!">{t("rp.incidents")}</th>
                  <th className="text-right!">{t("rp.downtime")}</th>
                </tr>
              </thead>
              <tbody>
                {report.byService.map((row) => (
                  <tr key={row.slug}>
                    <td className="font-medium">
                      <SectionLink href={`/services/${row.slug}`} className="hover:underline">
                        {row.name}
                      </SectionLink>
                    </td>
                    <td className="figure text-right text-[14px]">{row.incidents}</td>
                    <td className="figure text-right text-[14px]">{row.downtime > 0 ? formatSeconds(row.downtime) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel as="section">
          <PanelHeader title={t("rp.byRunbook")} subtitle={t("rp.byRunbookHint")} />
          {report.byRunbook.length === 0 ? (
            <EmptyState title={t("rp.nothing")} />
          ) : (
            <table data-fold className="table">
              <thead>
                <tr>
                  <th>{t("cmd.kind.runbook")}</th>
                  <th className="text-right!">{t("rp.done")}</th>
                  <th className="text-right!">{t("rp.avgTime")}</th>
                </tr>
              </thead>
              <tbody>
                {report.byRunbook.map((row) => (
                  <tr key={row.slug}>
                    <td className="font-medium">
                      <SectionLink href={`/runbooks/${row.slug}`} className="hover:underline">
                        {row.title}
                      </SectionLink>
                    </td>
                    <td className="figure text-right text-[14px]">
                      {row.completed}/{row.total}
                    </td>
                    <td className="figure text-right text-[14px]">{formatSeconds(row.seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel as="section" className="overflow-x-auto">
          <PanelHeader title={t("rp.workload")} subtitle={t("rp.workloadHint")} />
          {report.workload.length === 0 ? (
            <EmptyState title={t("rp.nothing")} />
          ) : (
            <table data-fold className="table">
              <thead>
                <tr>
                  <th>{t("common.name")}</th>
                  <th className="text-right!">{t("rp.acks")}</th>
                  <th className="text-right!">{t("nav.runbooks")}</th>
                  <th className="text-right!">{t("nav.tasks")}</th>
                </tr>
              </thead>
              <tbody>
                {report.workload.map((row) => (
                  <tr key={row.name}>
                    <td className="font-medium">{row.name}</td>
                    {[row.acks, row.runs, row.tasks].map((value, index) => (
                      <td key={index} className="figure text-right text-[14px]">
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </div>
  );
}
