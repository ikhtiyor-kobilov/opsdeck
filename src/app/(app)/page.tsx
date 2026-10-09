import Link from "next/link";
import {
  Activity as ActivityIcon,
  AlarmClock,
  BookOpen,
  CircleAlert,
  Gauge,
  PlayCircle,
  Radio,
  Server,
  Siren,
  TrendingUp,
} from "lucide-react";
import {
  Avatar,
  BarTrend,
  Chip,
  EmptyState,
  Panel,
  PanelHeader,
  StatusDot,
} from "@/components/ui";
import { CountUp, SpotlightPanel } from "@/components/motion";
import { Elapsed } from "@/components/elapsed";
import { DashboardTimeframe } from "@/components/dashboard-timeframe";
import { getCurrentUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { getDashboard, isTrendDays } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import {
  INCIDENT_STATUS,
  SEVERITY,
  SERVICE_STATUS,
  durationBetween,
  formatDateTime,
  relativeTime,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

function formatSeconds(seconds: number, t: (key: string) => string) {
  if (!seconds) return t("common.noResults").slice(0, 3) === "—" ? "n/a" : "n/a";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ trend?: string }>;
}) {
  const { trend: trendParam } = await searchParams;
  const trendDays = isTrendDays(Number(trendParam)) ? (Number(trendParam) as 7 | 14 | 30 | 90) : 14;
  const [{ t }, user, data] = await Promise.all([getI18n(), getCurrentUser(), getDashboard(trendDays)]);
  const { metrics } = data;
  const sev1Active = data.openIncidents.filter((i) => i.severity === "sev1");
  const degraded = data.services.filter((s) => s.status !== "operational");
  const emptyWorkspace = metrics.total30d === 0 && data.services.length === 0 && data.runRows.length === 0;

  return (
    <div className="space-y-6">
      {sev1Active.length > 0 ? (
        <div className="glow-border relative overflow-hidden rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 animate-pop">
          <div className="pointer-events-none absolute inset-0 tick" />
          <div className="flex flex-wrap items-center gap-3">
            <span className="relative flex size-2.5">
              <span className="absolute inset-0 rounded-full bg-rose-400" />
              <span className="absolute inset-0 animate-breathe rounded-full bg-rose-400" />
            </span>
            <p className="text-sm font-semibold text-rose-100">
              {sev1Active.length} {t("dash.sev1Active")} — {sev1Active[0].title}
            </p>
            <Link href={`/incidents/${sev1Active[0].id}`} className="btn btn-danger btn-sm ml-auto">
              {t("dash.joinRoom")} →
            </Link>
          </div>
        </div>
      ) : null}

      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="label mb-2">{t("nav.dashboard")}</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">
            {t("dash.welcome")}, {user?.name.split(" ")[0]}
          </h1>
          <p className="mt-2 text-[13.5px] text-muted">
            {metrics.openTotal} · {metrics.runbooksPublished} {t("rb.title").toLowerCase()} ·{" "}
            {metrics.servicesTotal} {t("svcs.tracked").toLowerCase()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/runbooks" className="btn btn-ghost">
            <BookOpen size={15} /> {t("nav.runbooks")}
          </Link>
          {canWrite(user, "incident:command") ? (
            <Link href="/incidents/new" className="btn btn-primary">
              <Siren size={15} /> {t("inc.declare")}
            </Link>
          ) : null}
        </div>
      </header>

      {emptyWorkspace ? (
        <Panel className="p-8">
          <EmptyState
            icon={<Server size={20} />}
            title={t("dash.noData")}
            description={t("dash.noDataDesc")}
            action={
              canWrite(user, "incident:command") ? (
                <Link href="/incidents/new" className="btn btn-primary btn-sm">
                  <Siren size={14} /> {t("inc.declare")}
                </Link>
              ) : null
            }
          />
        </Panel>
      ) : (
        <>
          <div className={emptyWorkspace ? "hidden" : "stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4"}>
            <SpotlightPanel className="p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="label">{t("dash.openIncidents")}</span>
                <CircleAlert size={15} className="text-faint" />
              </div>
              <div
                className={`mt-3 font-mono text-[26px] leading-none font-semibold ${
                  metrics.openTotal > 0 ? "text-amber-300" : "text-emerald-300"
                }`}
              >
                <CountUp value={metrics.openTotal} />
              </div>
              <div className="mt-2 text-xs text-faint">
                {metrics.sev1Total} SEV1 · {metrics.total30d} / 30
              </div>
            </SpotlightPanel>

            <SpotlightPanel className="p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="label">{t("dash.mtta")}</span>
                <AlarmClock size={15} className="text-faint" />
              </div>
              <div className="mt-3 font-mono text-[26px] leading-none font-semibold text-accent">
                {formatSeconds(metrics.mttaSeconds, t)}
              </div>
              <div className="mt-2 text-xs text-faint">{t("dash.mttaHint")}</div>
            </SpotlightPanel>

            <SpotlightPanel className="p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="label">{t("dash.mttr")}</span>
                <Gauge size={15} className="text-faint" />
              </div>
              <div
                className={`mt-3 font-mono text-[26px] leading-none font-semibold ${
                  metrics.mttrSeconds > 3600 ? "text-amber-300" : "text-emerald-300"
                }`}
              >
                {formatSeconds(metrics.mttrSeconds, t)}
              </div>
              <div className="mt-2 text-xs text-faint">{t("dash.mttrHint")}</div>
            </SpotlightPanel>

            <SpotlightPanel className="p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="label">{t("dash.degraded")}</span>
                <Server size={15} className="text-faint" />
              </div>
              <div
                className={`mt-3 font-mono text-[26px] leading-none font-semibold ${
                  degraded.length ? "text-rose-300" : "text-emerald-300"
                }`}
              >
                <CountUp value={degraded.length} />
              </div>
              <div className="mt-2 text-xs text-faint">{t("dash.tracked")}</div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {data.services.slice(0, 10).map((service) => (
                  <span key={service.id} title={`${service.name}: ${service.status}`}>
                    <StatusDot
                      className={SERVICE_STATUS[service.status].dot ?? "bg-slate-400"}
                      pulse={service.status !== "operational"}
                    />
                  </span>
                ))}
              </div>
            </SpotlightPanel>
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
            <Panel className="overflow-hidden">
              <PanelHeader
                title={t("dash.queue")}
                subtitle={t("dash.queueSub")}
                icon={<Radio size={15} />}
                action={
                  <Link href="/incidents" className="btn btn-ghost btn-sm">
                    {t("common.viewAll")}
                  </Link>
                }
              />
              {data.openIncidents.length === 0 ? (
                <EmptyState
                  icon={<CircleAlert size={20} />}
                  title={t("dash.noIncidents")}
                  description={t("dash.noIncidentsDesc")}
                />
              ) : (
                <ul className="divide-y divide-line/70">
                  {data.openIncidents.map((incident, index) => (
                    <li
                      key={incident.id}
                      className="animate-fade-up"
                      style={{ animationDelay: `${index * 45}ms` }}
                    >
                      <Link
                        href={`/incidents/${incident.id}`}
                        className="group flex items-center gap-4 px-5 py-3.5 transition hover:bg-white/[0.03]"
                      >
                        <Chip className={SEVERITY[incident.severity].className}>
                          {t(`sev.${incident.severity}`)}
                        </Chip>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-medium text-ink transition group-hover:text-accent">
                            {incident.title}
                          </p>
                          <p className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-faint">
                            <span>{incident.ref}</span>
                            <span>·</span>
                            <span>{incident.serviceName ?? t("inc.unassignedService")}</span>
                            <span>·</span>
                            <span>{incident.commanderName ?? t("inc.noCommander")}</span>
                          </p>
                        </div>
                        <div className="hidden text-right sm:block">
                          <p className="font-mono text-[13px] text-accent tabular-nums">
                            <Elapsed since={incident.detectedAt} until={incident.resolvedAt} />
                          </p>
                          <p className="label mt-0.5 flex items-center justify-end gap-1.5">
                            <StatusDot className={INCIDENT_STATUS[incident.status].dot} pulse />
                            {t(`status.${incident.status}`)}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <div className="space-y-4">
              <Panel>
                <PanelHeader
                  title={t("dash.volume")}
                  subtitle={t("dash.volumeSub")}
                  icon={<TrendingUp size={15} />}
                  action={<DashboardTimeframe value={data.trendDays} />}
                />
                <div className="px-5 py-4">
                  <BarTrend data={data.trend} />
                  <div className="mt-3 flex items-center gap-4">
                    <span className="flex items-center gap-1.5 text-[11px] text-faint">
                      <span className="size-2 rounded-sm bg-rose-400" /> {t("dash.major")}
                    </span>
                    <span className="flex items-center gap-1.5 text-[11px] text-faint">
                      <span className="size-2 rounded-sm bg-cyan-400/70" /> {t("dash.allLabel")}
                    </span>
                  </div>
                </div>
              </Panel>

              <Panel>
                <PanelHeader
                  title={t("dash.oncallNow")}
                  subtitle={t("dash.oncallSub")}
                  icon={<AlarmClock size={15} />}
                  action={
                    <Link href="/oncall" className="btn btn-ghost btn-sm">
                      {t("oc.schedule")}
                    </Link>
                  }
                />
                {data.oncallNow.length === 0 ? (
                  <EmptyState
                    icon={<AlarmClock size={20} />}
                    title={t("dash.noOncall")}
                    description={t("dash.noOncallDesc")}
                  />
                ) : (
                  <ul className="divide-y divide-line/70">
                    {data.oncallNow.map((shift) => (
                      <li key={shift.id} className="flex items-center gap-3 px-5 py-3">
                        <Avatar name={shift.userName} accent={shift.userAccent} size={34} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-medium">{shift.userName}</p>
                          <p className="truncate font-mono text-[11px] text-faint">
                            {shift.rotation}
                            {shift.serviceName ? ` · ${shift.serviceName}` : ""}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-accent">
                          {durationBetween(new Date(), shift.endsAt)} {t("dash.left")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Panel className="xl:col-span-2">
              <PanelHeader
                title={t("dash.audit")}
                subtitle={t("dash.auditSub")}
                icon={<ActivityIcon size={15} />}
                action={
                  <Link href="/activity" className="btn btn-ghost btn-sm">
                    {t("dash.fullLog")}
                  </Link>
                }
              />
              {data.activity.length === 0 ? (
                <EmptyState
                  icon={<ActivityIcon size={20} />}
                  title={t("act.nothing")}
                  description={t("act.nothingDesc")}
                />
              ) : (
                <ul className="divide-y divide-line/70">
                  {data.activity.map((entry, index) => (
                    <li
                      key={entry.id}
                      className="flex items-start gap-3 px-5 py-3 animate-fade-up"
                      style={{ animationDelay: `${index * 30}ms` }}
                    >
                      <span className="mt-1.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-2 text-faint ring-1 ring-line">
                        <ActivityIcon size={12} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] text-muted">
                          <span className="font-medium text-ink">{entry.actorName ?? "system"}</span>{" "}
                          {entry.summary}
                        </p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-faint">
                          {formatDateTime(entry.createdAt)} UTC · {relativeTime(entry.createdAt)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel>
              <PanelHeader
                title={t("dash.recentRuns")}
                subtitle={t("dash.recentRunsSub")}
                icon={<PlayCircle size={15} />}
              />
              {data.runRows.length === 0 ? (
                <EmptyState
                  icon={<PlayCircle size={20} />}
                  title={t("dash.noRuns")}
                  description={t("dash.noRunsDesc")}
                />
              ) : (
                <ul className="divide-y divide-line/70">
                  {data.runRows.map((run) => (
                    <li key={run.id} className="px-5 py-3">
                      <Link href={`/runbooks/${run.runbookSlug}`} className="group block">
                        <p className="truncate text-[13px] font-medium text-ink transition group-hover:text-accent">
                          {run.runbookTitle}
                        </p>
                        <p className="mt-0.5 flex items-center gap-2 font-mono text-[10.5px] text-faint">
                          <span
                            className={
                              run.status === "completed"
                                ? "text-emerald-300"
                                : run.status === "aborted"
                                  ? "text-rose-300"
                                  : "text-accent"
                            }
                          >
                            {run.status}
                          </span>
                          <span>·</span>
                          <span>{run.startedByName ?? "—"}</span>
                          <span>·</span>
                          <span>{relativeTime(run.startedAt)}</span>
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
