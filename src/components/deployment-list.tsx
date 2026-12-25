import { ExternalLink } from "lucide-react";
import { DeploymentStatusSelect } from "@/components/deployment-manager";
import { SectionLink } from "@/components/section-link";
import { Elapsed, Time } from "@/components/time";
import type { Translator } from "@/lib/i18n";
import type { DeploymentRow } from "@/lib/ops/deployments";
import type { DeploymentStatus } from "@/lib/ops/options";
import { cn } from "@/lib/utils";

const LOOK: Record<DeploymentStatus, string> = {
  in_progress: "bg-caution/15 text-info ring-caution/50",
  succeeded: "bg-safe/15 text-ok ring-safe/50",
  failed: "bg-fire text-white ring-transparent",
  rolled_back: "bg-alarm/15 text-hot ring-alarm/50",
};

export function DeploymentStatusChip({ status, t }: { status: DeploymentStatus; t: Translator }) {
  return <span className={cn("chip ring-1", LOOK[status])}>{t(`dep.status.${status}`)}</span>;
}

export function DeploymentTable({ rows, t, editable, withService = true }: { rows: DeploymentRow[]; t: Translator; editable: boolean; withService?: boolean }) {
  return (
    <table data-fold className={cn("table", withService && "md:min-w-[920px]")}>
      <thead>
        <tr>
          <th>{withService ? t("common.service") : t("dep.version")}</th>
          <th className="w-36">{t("common.status")}</th>
          <th className="extra w-32">{t("dep.environment")}</th>
          <th className="extra">{t("dep.linked")}</th>
          <th className="extra w-24 text-right!">{t("dep.took")}</th>
          <th className="w-32 text-right!">{t("dep.when")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>
              {withService ? (
                <SectionLink href={`/services/${row.serviceSlug}`} className="block font-medium hover:underline">
                  {row.serviceName}
                </SectionLink>
              ) : null}
              <span className="figure text-[13px]">
                {row.url ? (
                  <a href={row.url} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1">
                    {row.version} <ExternalLink size={12} />
                  </a>
                ) : (
                  row.version
                )}
              </span>
              <span className="text-[13px] text-muted">{row.actorName ? `, ${row.actorName}` : ""}</span>
              {row.note ? <span className="block max-w-[60ch] truncate text-[13px] text-muted">{row.note}</span> : null}
            </td>
            <td>{editable ? <DeploymentStatusSelect id={row.id} status={row.status} label={`${row.serviceName} ${row.version}: ${t("common.status")}`} /> : <DeploymentStatusChip status={row.status} t={t} />}</td>
            <td className="extra">{t(`env.${row.environment}`)}</td>
            <td className="extra">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                {row.incidentRef ? (
                  <SectionLink href={`/incidents/${row.incidentId}`} className="figure text-danger hover:underline">
                    {row.incidentRef}
                  </SectionLink>
                ) : null}
                {row.changeRef ? (
                  <SectionLink href={`/changes/${row.changeId}`} className="figure hover:underline">
                    {row.changeRef}
                  </SectionLink>
                ) : null}
                {row.commitSha ? <span className="figure text-muted">{row.commitSha.slice(0, 8)}</span> : null}
                {row.unplanned ? <span className="text-warn">{t("dep.unplannedShort")}</span> : null}
              </span>
            </td>
            <td className="extra figure text-right text-[13px]">
              <Elapsed since={row.startedAt} until={row.finishedAt} />
            </td>
            <td className="text-right text-[13px] text-muted">
              <Time value={row.startedAt} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
