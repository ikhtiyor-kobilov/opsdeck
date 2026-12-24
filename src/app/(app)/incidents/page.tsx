import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { FilterBar } from "@/components/filter-bar";
import { Elapsed, Time } from "@/components/time";
import { Chip, EmptyState, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listIncidents } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { INCIDENT_STATUS, INCIDENT_STATUS_ORDER, SEVERITY, SEVERITY_ORDER, cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("inc.title") };
}

export default async function IncidentsPage({ searchParams }: { searchParams: Promise<{ status?: string; severity?: string; q?: string }> }) {
  const [{ t }, params] = await Promise.all([getI18n(), searchParams]);
  const [user, incidents] = await Promise.all([requireSection("incidents"), listIncidents(params)]);
  const canDeclare = canWrite(user, "incident:command");
  const filtered = Boolean(params.q || params.status || params.severity);

  const groups = [
    { title: t("inc.activeTitle"), rows: incidents.filter((i) => i.status !== "resolved") },
    { title: t("inc.closedTitle"), rows: incidents.filter((i) => i.status === "resolved") },
  ].filter((group) => group.rows.length > 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("inc.title")}
        actions={
          canDeclare ? (
            <Link href="/incidents/new" className="btn btn-primary">
              <Plus size={16} /> {t("inc.declare")}
            </Link>
          ) : null
        }
      />
      <FilterBar
        placeholder={t("inc.search")}
        filters={[
          {
            key: "status",
            label: t("common.status"),
            options: [
              { value: "all", label: t("inc.anyStatus") },
              { value: "open", label: t("inc.openOnly") },
              ...INCIDENT_STATUS_ORDER.slice(1).map((value) => ({ value, label: t(`status.${value}`) })),
            ],
          },
          {
            key: "severity",
            label: t("common.severity"),
            options: [{ value: "all", label: t("inc.anySeverity") }, ...SEVERITY_ORDER.map((value) => ({ value, label: `${SEVERITY[value].label}, ${t(`sev.${value}.title`).toLowerCase()}` }))],
          },
        ]}
      />

      {groups.length === 0 ? (
        <Panel>
          <EmptyState title={filtered ? t("common.noResults") : t("inc.none")} description={filtered ? t("common.noResultsHint") : t("inc.noneHint")} />
        </Panel>
      ) : (
        groups.map((group) => (
          <Panel key={group.title} as="section">
            <PanelHeader title={group.title} action={<span className="figure text-[15px] text-muted">{group.rows.length}</span>} />
            <ul className="divide-y divide-line">
              {group.rows.map((incident) => (
                <li key={incident.id}>
                  <Link href={`/incidents/${incident.id}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-2 md:grid-cols-[62px_84px_1fr_150px_130px_96px]">
                    <Chip className={cn(SEVERITY[incident.severity].className, "justify-center")}>{SEVERITY[incident.severity].label}</Chip>
                    <span className="figure text-[13.5px] text-muted max-md:hidden">{incident.ref}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium">{incident.title}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {[incident.serviceName, incident.commanderName].filter(Boolean).join(", ") || t("inc.noCommander")}
                      </span>
                    </span>
                    <span className={cn("text-[14px] font-medium max-md:hidden", INCIDENT_STATUS[incident.status].text)}>{t(`status.${incident.status}`)}</span>
                    <Time value={incident.detectedAt} className="figure text-[13px] text-muted max-md:hidden" />
                    <Elapsed since={incident.detectedAt} until={incident.resolvedAt} className="figure text-right text-[14.5px]" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        ))
      )}
    </div>
  );
}
