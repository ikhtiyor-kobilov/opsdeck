import type { Metadata } from "next";
import Link from "next/link";
import { NewService, ServiceHealth } from "@/components/service-manager";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listServicesWithHealth } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { TIER_KEYS, cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.services") };
}

export default async function ServicesPage() {
  const [{ t }, user, rows] = await Promise.all([getI18n(), requireSection("services"), listServicesWithHealth()]);
  const canEdit = canWrite(user);
  const canSetHealth = canEdit || canWrite(user, "incident:command");
  const unhealthy = rows.filter(({ service }) => service.status !== "operational").length;

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.services")} description={rows.length === 0 ? undefined : unhealthy === 0 ? t("svcs.allHealthy", { count: rows.length }) : t("svcs.unhealthy", { count: unhealthy, total: rows.length })} actions={canEdit ? <NewService /> : null} />
      {rows.length === 0 ? (
        <Panel>
          <EmptyState title={t("svcs.none")} description={t("svcs.noneHint")} />
        </Panel>
      ) : (
        TIER_KEYS.map((tier) => {
          const list = rows.filter(({ service }) => service.tier === tier);
          return list.length === 0 ? null : (
            <section key={tier}>
              <h2 className="mb-1.5 text-[17px]">{t(`tier.${tier}`)}</h2>
              <Panel className="overflow-x-auto">
                <table data-fold className="table md:min-w-[760px] md:table-fixed">
                  <colgroup>
                    <col />
                    <col className="extra w-40" />
                    <col className="w-24" />
                    <col className="extra w-24" />
                    <col className="extra w-28" />
                    <col className="w-56" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>{t("common.name")}</th>
                      <th className="extra">{t("svcs.field.team")}</th>
                      <th className="text-right!">{t("nav.alerts")}</th>
                      <th className="extra text-right!">{t("nav.incidents")}</th>
                      <th className="extra text-right!">{t("nav.runbooks")}</th>
                      <th>{t("svcs.health")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map(({ service, runbookCount, openIncidents, liveAlerts }) => (
                      <tr key={service.id}>
                        <td>
                          <Link href={`/services/${service.slug}`} className="block text-[15px] font-medium hover:underline md:truncate">
                            {service.name}
                          </Link>
                          {service.description ? <span className="block truncate text-[13px] text-muted">{service.description}</span> : null}
                        </td>
                        <td className="extra truncate">{service.ownerTeam}</td>
                        <td className={cn("figure text-right text-[14.5px]", liveAlerts > 0 ? "text-danger" : "text-muted")}>{liveAlerts}</td>
                        <td className={cn("extra figure text-right text-[14.5px]", openIncidents > 0 ? "text-danger" : "text-muted")}>{openIncidents}</td>
                        <td className={cn("extra figure text-right text-[14.5px]", runbookCount === 0 ? "text-warn" : "text-muted")}>{runbookCount}</td>
                        <td>
                          <ServiceHealth id={service.id} status={service.status} editable={canSetHealth} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            </section>
          );
        })
      )}
    </div>
  );
}
