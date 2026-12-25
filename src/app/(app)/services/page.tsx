import type { Metadata } from "next";
import Link from "next/link";
import { FilterBar } from "@/components/filter-bar";
import { NewService } from "@/components/service-manager";
import { ServiceMap } from "@/components/service-map";
import { ServiceState } from "@/components/service-state";
import { EmptyState, Meter, PageHeader, Panel, Readouts } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { loadCatalogue } from "@/lib/ops/catalogue";
import { SCORECARD } from "@/lib/ops/health";
import { loadScheduleOptions } from "@/lib/ops/oncall-store";
import { canWrite } from "@/lib/rbac";
import { TIER_KEYS, cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.services") };
}

const WORST = ["major_outage", "partial_outage", "degraded", "maintenance", "operational"];

export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ q?: string; tier?: string; missing?: string; view?: string }> }) {
  const [{ t }, user, catalogue, params, schedules] = await Promise.all([getI18n(), requireSection("services"), loadCatalogue(), searchParams, loadScheduleOptions()]);
  const canEdit = canWrite(user);
  const all = catalogue.services;
  const q = params.q?.trim().toLowerCase() ?? "";
  const missing = SCORECARD.find((key) => key === params.missing);
  const rows = all
    .filter(({ service, card }) => (!q || [service.name, service.slug, service.ownerTeam, service.description].some((text) => text?.toLowerCase().includes(q))) && (!params.tier || params.tier === "all" || service.tier === params.tier) && (!missing || card.missing.includes(missing)))
    .sort((a, b) => WORST.indexOf(a.health.status) - WORST.indexOf(b.health.status));
  const troubled = all.filter((row) => row.health.status !== "operational").length;
  const ready = all.length ? Math.round(all.reduce((sum, row) => sum + row.card.percent, 0) / all.length) : 0;
  const map = params.view === "map";
  const name = (id: number | null) => all.find((row) => row.service.id === id)?.service.name;

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.services")} description={t("svcs.description")} actions={canEdit ? <NewService schedules={schedules} services={all.map(({ service }) => ({ id: service.id, name: service.name }))} /> : null} />
      {all.length === 0 ? (
        <Panel>
          <EmptyState title={t("svcs.none")} description={t("svcs.noneHint")} />
        </Panel>
      ) : (
        <>
          <Readouts
            items={[
              { label: t("svcs.total"), value: all.length },
              { label: t("svcs.troubled"), value: troubled, tone: troubled > 0 ? "danger" : "default" },
              { label: t("svcs.readiness"), value: `${ready}%`, hint: t("svcs.readinessHint"), tone: ready < 50 ? "warn" : "default" },
              { label: t("svcs.missing.onCall"), value: all.filter((row) => row.card.missing.includes("onCall")).length, href: "/services?missing=onCall" },
              { label: t("svcs.missing.monitor"), value: all.filter((row) => row.card.missing.includes("monitor")).length, href: "/services?missing=monitor" },
            ]}
          />
          <nav aria-label={t("nav.services")} className="tabs">
            <Link href="/services" className="tab" aria-current={map ? undefined : "page"}>
              {t("svcs.list")}
            </Link>
            <Link href="/services?view=map" className="tab" aria-current={map ? "page" : undefined}>
              {t("svcs.map")}
            </Link>
          </nav>
          {map ? (
            <Panel>{catalogue.edges.length === 0 ? <EmptyState title={t("svcs.noMap")} description={t("svcs.noMapHint")} /> : <ServiceMap catalogue={catalogue} label={t("svcs.map")} hint={t("svcs.mapHint")} />}</Panel>
          ) : (
            <>
              <FilterBar
                placeholder={t("svcs.search")}
                filters={[
                  { key: "tier", label: t("svcs.field.tier"), options: [{ value: "all", label: t("svcs.field.tier") }, ...TIER_KEYS.map((value) => ({ value, label: t(`tier.${value}`) }))] },
                  { key: "missing", label: t("svcs.missing"), options: [{ value: "all", label: t("svcs.missing") }, ...SCORECARD.map((value) => ({ value, label: t(`svcs.missing.${value}`) }))] },
                ]}
              />
              <Panel className="overflow-x-auto">
                {rows.length === 0 ? (
                  <EmptyState title={t("common.noResults")} description={t("common.noResultsHint")} />
                ) : (
                  <table data-fold className="table md:min-w-[960px]">
                    <thead>
                      <tr>
                        <th>{t("common.name")}</th>
                        <th className="w-44">{t("svcs.health")}</th>
                        <th className="extra w-24">{t("svcs.field.tier")}</th>
                        <th className="extra w-40">{t("svcs.field.team")}</th>
                        <th className="extra w-20 text-right!">{t("nav.alerts")}</th>
                        <th className="extra w-24 text-right!">{t("nav.incidents")}</th>
                        <th className="extra w-28 text-right!">{t("nav.monitors")}</th>
                        <th className="extra w-40">{t("svcs.readiness")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ service, health, card, cause, ...row }) => (
                        <tr key={service.id}>
                          <td>
                            <Link href={`/services/${service.slug}`} className="block font-medium hover:underline">
                              {service.name}
                            </Link>
                            {cause && health.status !== "operational" ? <span className="block text-[13px] text-danger">{t("svcs.cause", { name: name(cause) ?? "" })}</span> : service.description ? <span className="line-clamp-1 text-[13px] text-muted">{service.description}</span> : null}
                          </td>
                          <td>
                            <ServiceState health={health} t={t} />
                          </td>
                          <td className="extra">{t(`tier.${service.tier}`)}</td>
                          <td className={cn("extra", !service.ownerTeam && "text-warn")}>{service.ownerTeam || t("svcs.missing.owner")}</td>
                          <td className={cn("extra figure text-right", row.liveAlerts > 0 ? "text-danger" : "text-muted")}>{row.liveAlerts}</td>
                          <td className={cn("extra figure text-right", row.openIncidents > 0 ? "text-danger" : "text-muted")}>{row.openIncidents}</td>
                          <td className={cn("extra figure text-right", row.monitorsDown > 0 ? "text-danger" : "text-muted")}>{row.monitors === 0 ? "–" : `${row.monitors - row.monitorsDown}/${row.monitors}`}</td>
                          <td className="extra">
                            <span className="flex items-center gap-3">
                              <Meter value={card.percent / 100} tone={card.percent < 50 ? "warn" : undefined} label={t("svcs.readiness")} className="flex-1" />
                              <span className="figure w-9 text-right text-[13px]">{card.percent}%</span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Panel>
            </>
          )}
        </>
      )}
    </div>
  );
}
