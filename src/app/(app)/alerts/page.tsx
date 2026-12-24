import type { Metadata } from "next";
import { Download } from "lucide-react";
import { AlertList, RaiseAlert } from "@/components/alert-list";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader, Readouts } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { SEVERITIES } from "@/lib/ops/options";
import { alertCounts, listAlertSources, listAlerts, listRunbooksFor } from "@/lib/ops/queries";
import { listServiceOptions } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { isId } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.alerts") };
}

type Search = { state?: string; severity?: string; q?: string; focus?: string };

export default async function AlertsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("alerts")]);
  const focus = isId(Number(params.focus)) ? Number(params.focus) : null;
  const [listed, counts, services, sources] = await Promise.all([listAlerts(params), alertCounts(), listServiceOptions(), listAlertSources()]);
  // A link from a notification must work even after the alert left this view.
  const focused = focus && !listed.some((alert) => alert.id === focus) ? await listAlerts({ id: focus, state: "all" }) : [];
  const alerts = [...focused, ...listed];
  const runbooks = await listRunbooksFor([...new Set(alerts.flatMap((alert) => (alert.serviceId ? [alert.serviceId] : [])))]);
  const canManage = canWrite(user, "alert:manage");
  const query = new URLSearchParams(Object.entries(params).filter(([key, value]) => key !== "focus" && value) as [string, string][]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.alerts")}
        actions={
          <>
            <a href={`/api/export/alerts?${query}`} className="btn btn-ghost" download>
              <Download size={16} /> CSV
            </a>
            {canManage ? <RaiseAlert services={services} /> : null}
          </>
        }
      />
      <Readouts
        items={[
          { label: t("al.status.firing"), value: counts.firing, tone: counts.firing ? "danger" : "ok" },
          { label: t("al.status.acknowledged"), value: counts.acknowledged, tone: counts.acknowledged ? "warn" : "default" },
          { label: t("al.status.suppressed"), value: counts.suppressed },
        ]}
      />
      <FilterBar
        placeholder={t("al.search")}
        ignore={["focus"]}
        filters={[
          {
            key: "state",
            label: t("common.status"),
            options: [{ value: "all", label: t("al.live"), empty: true }, ...["firing", "acknowledged", "suppressed", "resolved"].map((value) => ({ value, label: t(`al.status.${value}`) })), { value: "all", label: t("common.all") }],
          },
          { key: "severity", label: t("common.severity"), options: [{ value: "", label: t("inc.anySeverity"), empty: true }, ...SEVERITIES.map((value) => ({ value, label: t(`al.sev.${value}`) }))] },
        ]}
      />
      <AlertList key={focus ?? 0} alerts={alerts} runbooks={runbooks} focus={focus} canManage={canManage} canIncident={canWrite(user, "incident:command")} hasSources={sources.length > 0} canConfigure={canWrite(user, "alert:configure")} filtered={query.size > 0} />
    </div>
  );
}
