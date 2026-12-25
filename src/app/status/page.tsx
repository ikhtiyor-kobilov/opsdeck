import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { I18nProvider } from "@/components/i18n-provider";
import { Brand } from "@/components/logo";
import { RefreshEvery } from "@/components/refresh-every";
import { ServiceState } from "@/components/service-state";
import { Time } from "@/components/time";
import { Chip, Panel, PanelHeader } from "@/components/ui";
import { getI18n } from "@/lib/i18n";
import { memo } from "@/lib/memo";
import { loadCatalogue } from "@/lib/ops/catalogue";
import { uptimeByDay } from "@/lib/ops/monitors";
import { formatPercent } from "@/lib/ops/monitor-rules";
import { UptimeBars, sumUptime } from "@/components/uptime-bars";
import { listIncidents } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { defaultTimeZone } from "@/lib/time";
import { INCIDENT_STATUS, SEVERITY, cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("st.title"), robots: { index: false, follow: false } };
}

const DAYS = 90;
const WEEK_MS = 7 * 86_400_000;

/** Open to the whole internet, and busiest when things are broken: the database is asked at most once in 15 seconds. */
const readStatus = memo(15_000, () => Promise.all([loadCatalogue(), listIncidents({}), uptimeByDay(DAYS, defaultTimeZone(), "service")]));

/** For people without an account: which services work, and what is being done about the rest. */
export default async function StatusPage() {
  if (!(await getSettings()).statusPagePublic) notFound();
  const zone = defaultTimeZone();
  const [{ t, locale }, [{ services }, incidents, uptime]] = await Promise.all([getI18n(), readStatus()]);
  const open = incidents.filter((incident) => incident.status !== "resolved");
  const since = new Date().getTime() - WEEK_MS;
  const recent = incidents.filter((incident) => incident.resolvedAt && incident.resolvedAt.getTime() > since);
  const down = services.filter(({ health }) => health.status !== "operational");
  const calm = open.length === 0 && down.length === 0;

  return (
    <I18nProvider locale={locale} timeZone={zone} signedIn={false}>
      <RefreshEvery seconds={60} />
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:py-12">
        <div className="flex items-center justify-between gap-4">
          <Brand size={30} />
          <Link href="/login" className="link text-[14px]">
            {t("st.signIn")}
          </Link>
        </div>
        <div className={cn("rounded-panel border px-5 py-5", calm ? "border-safe/50 bg-safe/10" : "border-fire/50 bg-fire/10")}>
          <h1 className={cn("text-[clamp(18px,2.4vw,21px)] leading-tight", calm ? "text-ok" : "text-danger")}>{t(calm ? "st.allGood" : "st.degraded")}</h1>
          <p className="mt-1.5 text-[14px] text-muted">
            {t("st.updated")} <Time value={new Date()} style="time" />
          </p>
        </div>
        {services.length > 0 ? (
          <Panel as="section">
            <PanelHeader title={t("nav.services")} subtitle={t("mon.uptimeDays", { count: DAYS })} />
            <ul className="divide-y divide-line">
              {services.map(({ service, health }) => {
                const days = uptime.get(service.id) ?? [];
                return (
                  <li key={service.id} className="space-y-2 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <span className="text-[14px] font-medium">{service.name}</span>
                      <span className="flex items-center gap-4">
                        {days.length > 0 ? <span className="figure text-[13px] text-muted">{formatPercent(sumUptime(days))}</span> : null}
                        <ServiceState health={health} t={t} withReason={false} />
                      </span>
                    </div>
                    {days.length > 0 ? <UptimeBars days={days} label={`${service.name}: ${t("mon.uptimeDays", { count: DAYS })}`} empty={t("mon.noData")} /> : null}
                  </li>
                );
              })}
            </ul>
          </Panel>
        ) : null}
        {[
          { title: t("st.active"), rows: open },
          { title: t("st.recent"), rows: recent },
        ].map(({ title, rows }) =>
          rows.length > 0 ? (
            <Panel key={title} as="section">
              <PanelHeader title={title} />
              <ul className="divide-y divide-line">
                {rows.map((incident) => (
                  <li key={incident.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3">
                    <Chip className={SEVERITY[incident.severity].className}>{SEVERITY[incident.severity].label}</Chip>
                    <span className="min-w-0 flex-1 basis-64">
                      <span className="block text-[14px] font-medium">{incident.title}</span>
                      <span className="block text-[13px] text-muted">
                        {incident.serviceName ? `${incident.serviceName}, ` : null}
                        <Time value={incident.detectedAt} />
                      </span>
                    </span>
                    <Chip className={INCIDENT_STATUS[incident.status].className}>{t(`status.${incident.status}`)}</Chip>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null,
        )}
      </main>
    </I18nProvider>
  );
}
