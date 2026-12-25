import type { Metadata } from "next";
import Link from "next/link";
import { NewSlo } from "@/components/slo-manager";
import { BudgetMeter, SloStateChip } from "@/components/slo-state";
import { SectionLink } from "@/components/section-link";
import { EmptyState, PageHeader, Panel, Readouts } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { formatPercent } from "@/lib/ops/monitor-rules";
import { listMonitors } from "@/lib/ops/monitors";
import { listSlos } from "@/lib/ops/slos";
import { listServiceOptions } from "@/lib/queries";
import { hasPermission } from "@/lib/rbac";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.slos") };
}

const ORDER = ["burning", "exhausted", "at_risk", "no_data", "healthy"];

export default async function SlosPage() {
  const [{ t }, user, all] = await Promise.all([getI18n(), requireSection("slos"), listSlos()]);
  const canManage = hasPermission(user.role, "monitor:manage");
  const [services, monitors] = canManage ? await Promise.all([listServiceOptions(), listMonitors()]) : [[], []];
  const slos = [...all].sort((a, b) => ORDER.indexOf(a.status.state) - ORDER.indexOf(b.status.state));
  const count = (...states: string[]) => slos.filter((slo) => states.includes(slo.status.state)).length;

  // A spent budget can go on burning, so this is asked of the alert rules and not of the state.
  const burning = slos.filter((slo) => slo.status.firing?.severity === "critical").length;

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.slos")} description={t("slo.description")} actions={canManage ? <NewSlo services={services} monitors={monitors} /> : null} />
      {slos.length === 0 ? (
        <Panel>
          <EmptyState title={t("slo.none")} description={t("slo.noneHint")} />
        </Panel>
      ) : (
        <>
          <Readouts
            items={[
              { label: t("slo.met"), value: `${slos.filter((slo) => slo.status.budgetLeft !== null && slo.status.budgetLeft > 0).length}/${slos.length - count("no_data")}` },
              { label: t("slo.state.burning"), value: burning, tone: burning > 0 ? "danger" : "default" },
              { label: t("slo.state.exhausted"), value: count("exhausted"), tone: count("exhausted") > 0 ? "danger" : "default" },
              { label: t("slo.state.at_risk"), value: count("at_risk"), tone: count("at_risk") > 0 ? "warn" : "default" },
            ]}
          />
          <Panel className="overflow-x-auto">
            <table data-fold className="table md:min-w-[900px]">
              <thead>
                <tr>
                  <th>{t("slo.objective")}</th>
                  <th className="w-36">{t("common.status")}</th>
                  <th className="extra w-28 text-right!">{t("slo.target")}</th>
                  <th className="extra w-28 text-right!">{t("slo.actual")}</th>
                  <th className="w-52">{t("slo.budgetLeft")}</th>
                  <th className="extra w-28 text-right!">{t("slo.burnShort", { hours: 1 })}</th>
                  <th className="extra w-28 text-right!">{t("slo.burnShort", { hours: 6 })}</th>
                </tr>
              </thead>
              <tbody>
                {slos.map((slo) => {
                  const rate = (minutes: number) => slo.status.burn.find((row) => row.minutes === minutes)?.rate ?? null;
                  return (
                    <tr key={slo.id}>
                      <td>
                        <Link href={`/slos/${slo.id}`} className="block w-fit pt-0.5 font-medium hover:underline">
                          {slo.name}
                        </Link>
                        <SectionLink href={`/services/${slo.serviceSlug}`} className="inline-block py-1 text-[13px] text-muted hover:underline">
                          {slo.serviceName}
                        </SectionLink>
                      </td>
                      <td>
                        <SloStateChip state={slo.status.state} t={t} />
                      </td>
                      <td className="extra figure text-right">
                        {slo.target}%<span className="block text-[12px] text-muted">{t("oc.days", { count: slo.windowDays })}</span>
                      </td>
                      <td className={cn("extra figure text-right", slo.status.sli !== null && slo.status.sli < slo.target && "text-danger")}>{formatPercent(slo.status.sli, 3)}</td>
                      <td>
                        <BudgetMeter left={slo.status.budgetLeft} label={t("slo.budgetLeft")} />
                      </td>
                      {[60, 360].map((minutes) => (
                        <td key={minutes} className={cn("extra figure text-right", (rate(minutes) ?? 0) > 1 && "text-warn")}>
                          {rate(minutes) === null ? "–" : `${rate(minutes)!.toFixed(1)}×`}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        </>
      )}
    </div>
  );
}
