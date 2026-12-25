import type { Metadata } from "next";
import { Download } from "lucide-react";
import { DayBars } from "@/components/day-bars";
import { DeploymentTable } from "@/components/deployment-list";
import { NewDeployment } from "@/components/deployment-manager";
import { DoraPanel } from "@/components/dora-panel";
import { FilterBar } from "@/components/filter-bar";
import { CodeBlock } from "@/components/secret";
import { SectionLink } from "@/components/section-link";
import { Time } from "@/components/time";
import { EmptyState, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { getI18n } from "@/lib/i18n";
import { deliveryReport, deploymentsByDay, listDeployments, runningVersions } from "@/lib/ops/deployments";
import { ENVIRONMENTS } from "@/lib/ops/options";
import { listServiceOptions } from "@/lib/queries";
import { Pager, pageOf } from "@/components/pager";
import { hasPermission } from "@/lib/rbac";
import { startOfLocalDay } from "@/lib/time";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.deployments") };
}

const DAYS = 30;
const PER_PAGE = 50;

export default async function DeploymentsPage({ searchParams }: { searchParams: Promise<{ environment?: string; service?: string; page?: string }> }) {
  const [{ t }, user, params] = await Promise.all([getI18n(), requireSection("deployments"), searchParams]);
  const service = params.service && params.service !== "all" ? params.service : undefined;
  const from = startOfLocalDay(new Date(), user.timezone, 1 - DAYS);
  const page = pageOf(params.page);
  const [found, dora, perDay, versions, services] = await Promise.all([listDeployments({ environment: params.environment, service, limit: PER_PAGE + 1, offset: (page - 1) * PER_PAGE }), deliveryReport(from, DAYS, { service }), deploymentsByDay(from, user.timezone, { service }), runningVersions(), listServiceOptions()]);
  const rows = found.slice(0, PER_PAGE);
  const editable = hasPermission(user.role, "deployment:write");
  const byService = [...Map.groupBy(versions, (row) => row.serviceId).values()];
  const snippet = `curl -fsS ${baseUrl()}/api/deployments \\
  -H "authorization: Bearer $OPSCRAFT_TOKEN" \\
  -H "content-type: application/json" \\
  -d "{
    \\"service\\": \\"${services[0]?.slug ?? "payments-api"}\\",
    \\"environment\\": \\"production\\",
    \\"version\\": \\"$CI_COMMIT_TAG\\",
    \\"status\\": \\"succeeded\\",
    \\"externalId\\": \\"$CI_PIPELINE_ID\\",
    \\"commitSha\\": \\"$CI_COMMIT_SHA\\",
    \\"committedAt\\": \\"$CI_COMMIT_TIMESTAMP\\",
    \\"url\\": \\"$CI_PIPELINE_URL\\"
  }"`;

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.deployments")} description={t("dep.description")} actions={
          <>
            <a href={`/api/export/deployments?${new URLSearchParams({ ...(service ? { service } : {}), ...(params.environment ? { environment: params.environment } : {}) })}`} className="btn btn-ghost" download>
              <Download size={16} /> CSV
            </a>
            {editable && services.length > 0 ? <NewDeployment services={services} /> : null}
          </>
        } />
      <section className="space-y-2">
        <DoraPanel {...dora} t={t} />
        <p className="text-[13px] text-muted">{t("dora.note", { count: DAYS })}</p>
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel as="section">
          <DayBars title={t("dep.perDay")} dayLabel={t("mon.time")} data={perDay.map((row) => ({ label: row.day.slice(5).split("-").reverse().join("."), value: row.value }))} />
        </Panel>
        <Panel as="section" className="overflow-x-auto">
          <PanelHeader title={t("dep.running")} />
          {byService.length === 0 ? <p className="px-4 py-5 text-[14px] text-muted">{t("dep.none")}</p> : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t("common.service")}</th>
                  {ENVIRONMENTS.map((environment) => (
                    <th key={environment}>{t(`env.${environment}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {byService.map((list) => (
                  <tr key={list[0]!.serviceId}>
                    <td>
                      <SectionLink href={`/services/${list[0]!.slug}`} className="inline-block py-0.5 font-medium hover:underline">
                        {list[0]!.name}
                      </SectionLink>
                    </td>
                    {ENVIRONMENTS.map((environment) => {
                      const row = list.find((entry) => entry.environment === environment);
                      return (
                        <td key={environment} className="text-[13px]">
                          {row ? (
                            <>
                              <span className="figure block">{row.version}</span>
                              <Time value={row.at} style="relative" className="text-muted" />
                            </>
                          ) : (
                            <span className="text-muted">–</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
      <FilterBar
        search={false}
        filters={[
          { key: "service", label: t("common.service"), options: [{ value: "all", label: t("rb.allServices") }, ...services.map((row) => ({ value: row.slug, label: row.name }))] },
          { key: "environment", label: t("dep.environment"), options: [{ value: "all", label: t("dep.allEnvironments") }, ...ENVIRONMENTS.map((value) => ({ value, label: t(`env.${value}`) }))] },
        ]}
      />
      <Panel as="section" className="overflow-x-auto">
        {rows.length === 0 ? <EmptyState title={t("dep.none")} description={t("dep.noneHint")} /> : <DeploymentTable rows={rows} t={t} editable={editable} />}
      </Panel>
      <Pager path="/deployments" params={params} page={page} hasNext={found.length > PER_PAGE} t={t} />
      {editable ? (
        <Panel as="section" className="p-4">
          <details>
            <summary className="cursor-pointer text-[14px] font-semibold">{t("dep.ci")}</summary>
            <p className="my-3 max-w-[80ch] text-[14px] text-muted">{t("dep.ciHint")}</p>
            <CodeBlock>{snippet}</CodeBlock>
          </details>
        </Panel>
      ) : null}
    </div>
  );
}
