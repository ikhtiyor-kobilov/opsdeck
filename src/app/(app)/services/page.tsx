import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, CircleAlert, ExternalLink, GitBranch, Users } from "lucide-react";
import { Chip, EmptyState, PageHeader, Panel, Stat } from "@/components/ui";
import { ServiceCreateForm, ServiceStatusControl } from "@/components/service-manager";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { listServicesWithHealth } from "@/lib/queries";
import { SERVICE_STATUS, TIERS, cn } from "@/lib/utils";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "Services" };
export const dynamic = "force-dynamic";

export default async function ServicesPage() {
  const { t } = await getI18n();
  const [user, services] = await Promise.all([getCurrentUser(), listServicesWithHealth()]);

  const counts = {
    total: services.length,
    operational: services.filter((s) => s.service.status === "operational").length,
    critical: services.filter((s) => s.service.tier === "critical").length,
    incidents: services.reduce((sum, s) => sum + Number(s.openIncidents), 0),
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("svcs.title")}
        title={t("svcs.title")}
        description={t("svcs.description")}
        actions={canWrite(user) ? <ServiceCreateForm /> : null}
      />

      <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t("svcs.tracked")} value={counts.total} icon={<GitBranch size={15} />} />
        <Stat
          label="Fully operational"
          value={counts.operational}
          tone={counts.operational === counts.total ? "ok" : "warn"}
          icon={<CircleAlert size={15} />}
        />
        <Stat label="Tier 1 services" value={counts.critical} tone="accent" icon={<Users size={15} />} />
        <Stat
          label={t("dash.openIncidents")}
          value={counts.incidents}
          tone={counts.incidents ? "warn" : "ok"}
          icon={<CircleAlert size={15} />}
        />
      </div>

      {services.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<GitBranch size={20} />}
            title={t("svcs.noData")}
            description={t("svcs.noDataDesc")}
          />
        </Panel>
      ) : (
        <div className="stagger grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {services.map(({ service, runbookCount, openIncidents, incident30d }) => {
            const status = SERVICE_STATUS[service.status];
            return (
              <article key={service.id} className="panel panel-hover flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/services/${service.slug}`}
                      className="block truncate font-mono text-[14.5px] font-semibold text-ink transition hover:text-accent"
                    >
                      {service.name}
                    </Link>
                    <p className={cn("mt-1 font-mono text-[11px]", TIERS[service.tier].className)}>
                      {TIERS[service.tier].label}
                    </p>
                  </div>
                  <Chip className={cn("bg-surface-2 ring-line", status.className)}>
                    <span className={cn("size-1.5 rounded-full", status.dot)} />
                    {status.label}
                  </Chip>
                </div>

                <p className="mt-3 line-clamp-2 text-[12.5px] leading-relaxed text-muted">
                  {service.description ?? "No description."}
                </p>

                <div className="mt-4 grid grid-cols-3 gap-2 border-y border-line/70 py-3 text-center">
                  <div>
                    <p className="font-mono text-[15px] font-semibold text-ink">{Number(runbookCount)}</p>
                    <p className="label">runbooks</p>
                  </div>
                  <div>
                    <p
                      className={cn(
                        "font-mono text-[15px] font-semibold",
                        Number(openIncidents) > 0 ? "text-rose-300" : "text-ink",
                      )}
                    >
                      {Number(openIncidents)}
                    </p>
                    <p className="label">open</p>
                  </div>
                  <div>
                    <p className="font-mono text-[15px] font-semibold text-ink">{Number(incident30d)}</p>
                    <p className="label">30d</p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-faint">
                  {service.ownerTeam ? (
                    <span className="flex items-center gap-1.5">
                      <Users size={11} /> {service.ownerTeam}
                    </span>
                  ) : null}
                  {service.repoUrl ? (
                    <a
                      href={service.repoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 transition hover:text-accent"
                    >
                      <ExternalLink size={11} /> repo
                    </a>
                  ) : null}
                </div>

                {canWrite(user) ? (
                  <div className="mt-4 border-t border-line/70 pt-4">
                    <p className="label mb-2">Set health</p>
                    <ServiceStatusControl serviceId={service.id} current={service.status} compact />
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <p className="label flex items-center gap-2">
        <BookOpen size={12} /> open a service to see its runbooks, incident history and on-call
        coverage
      </p>
    </div>
  );
}
