import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { AssetIssues } from "@/components/asset-issues";
import { NewAsset } from "@/components/asset-manager";
import { FilterBar } from "@/components/filter-bar";
import { CodeBlock } from "@/components/secret";
import { SectionLink } from "@/components/section-link";
import { EmptyState, PageHeader, Panel, Readouts } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { getI18n } from "@/lib/i18n";
import { ASSET_ISSUES, duplicateAddresses, listAssets } from "@/lib/ops/assets";
import { ASSET_KINDS, ASSET_STATUSES, ENVIRONMENTS } from "@/lib/ops/options";
import { listServiceOptions } from "@/lib/queries";
import { Pager, pageOf } from "@/components/pager";
import { hasPermission } from "@/lib/rbac";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.assets") };
}

const PER_PAGE = 100;

const REPORT = (url: string) => `#!/bin/sh
# /etc/cron.daily/opscraft-report, Debian and Ubuntu
set -eu
. /etc/opscraft.env   # OPSCRAFT_TOKEN=..., chmod 600
. /etc/os-release
updates=$(apt-get -s -o Debug::NoLocking=true upgrade | grep -c '^Inst' || true)
patched=$(date -u -r /var/log/dpkg.log +%Y-%m-%dT%H:%M:%SZ)
reboot=$([ -e /var/run/reboot-required ] && echo true || echo false)
curl -fsS -m 20 ${url}/api/assets/report \\
  -H "authorization: Bearer $OPSCRAFT_TOKEN" -H "content-type: application/json" \\
  -d "{\\"name\\":\\"$(hostname -s)\\",\\"os\\":\\"$PRETTY_NAME\\",
       \\"addresses\\":[\\"$(hostname -I | awk '{print $1}')\\"],
       \\"cpuCores\\":$(nproc),
       \\"memoryMb\\":$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo),
       \\"diskGb\\":$(df -BG --output=size / | tail -1 | tr -dc 0-9),
       \\"pendingUpdates\\":$updates,\\"patchedAt\\":\\"$patched\\",\\"rebootRequired\\":$reboot}"`;

export default async function AssetsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [{ t }, user, params] = await Promise.all([getI18n(), requireSection("assets"), searchParams]);
  const canWrite = hasPermission(user.role, "asset:write");
  const [found, all, duplicates, services] = await Promise.all([listAssets(params), listAssets(), duplicateAddresses(), canWrite ? listServiceOptions() : []]);
  const having = (issue: (typeof ASSET_ISSUES)[number]) => all.filter((asset) => asset.issues.includes(issue)).length;
  const page = pageOf(params.page);
  const rows = found.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value) as [string, string][]);
  const option = (value: string, label: string) => ({ value, label });

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.assets")}
        description={t("as.description")}
        actions={
          <>
            <a href={`/api/export/assets?${query}`} className="btn btn-ghost" download>
              <Download size={16} /> CSV
            </a>
            {canWrite ? <NewAsset services={services} /> : null}
          </>
        }
      />
      {all.length > 0 ? (
        <Readouts
          items={[
            { label: t("as.total"), value: all.length },
            { label: t("as.issue.support_over"), value: having("support_over"), tone: having("support_over") > 0 ? "danger" : "default", href: "/assets?issue=support_over" },
            { label: t("as.issue.unpatched"), value: having("unpatched"), tone: having("unpatched") > 0 ? "warn" : "default", href: "/assets?issue=unpatched" },
            { label: t("as.issue.reboot"), value: having("reboot"), tone: having("reboot") > 0 ? "warn" : "default", href: "/assets?issue=reboot" },
            { label: t("as.issue.no_backup"), value: having("no_backup"), tone: having("no_backup") > 0 ? "danger" : "default", href: "/assets?issue=no_backup" },
          ]}
        />
      ) : null}
      {duplicates.length > 0 ? (
        <p className="notice">
          {t("as.duplicates")} {duplicates.map((row) => `${row.address} (${row.names.join(", ")})`).join("; ")}
        </p>
      ) : null}
      <FilterBar
        placeholder={t("as.search")}
        filters={[
          { key: "kind", label: t("as.kind"), options: [option("all", t("as.kind")), ...ASSET_KINDS.map((value) => option(value, t(`as.kind.${value}`)))] },
          { key: "environment", label: t("dep.environment"), options: [option("all", t("dep.allEnvironments")), ...ENVIRONMENTS.map((value) => option(value, t(`env.${value}`)))] },
          { key: "status", label: t("common.status"), options: [{ value: "", label: t("as.inUse"), empty: true }, ...ASSET_STATUSES.map((value) => option(value, t(`as.status.${value}`))), option("all", t("common.all"))] },
          { key: "issue", label: t("as.issue"), options: [option("all", t("as.issue")), ...ASSET_ISSUES.map((value) => option(value, t(`as.issue.${value}`)))] },
        ]}
      />
      <Panel className="overflow-x-auto">
        {rows.length === 0 ? (
          <EmptyState title={t(all.length === 0 ? "as.none" : "common.noResults")} description={t(all.length === 0 ? "as.noneHint" : "common.noResultsHint")} />
        ) : (
          <table data-fold className="table md:min-w-[960px]">
            <thead>
              <tr>
                <th className="md:w-64">{t("common.name")}</th>
                <th className="extra w-24">{t("as.kind")}</th>
                <th className="extra w-28">{t("dep.environment")}</th>
                <th className="extra w-36">{t("as.os")}</th>
                <th className="extra w-44">{t("as.owner")}</th>
                <th>{t("as.issue")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((asset) => (
                <tr key={asset.id}>
                  <td>
                    <Link href={`/assets/${asset.id}`} className="figure block font-medium hover:underline">
                      {asset.name}
                    </Link>
                    <span className="figure text-[13px] text-muted">{asset.addresses.slice(0, 2).join(", ")}</span>
                  </td>
                  <td className="extra">{t(`as.kind.${asset.kind}`)}</td>
                  <td className="extra">{t(`env.${asset.environment}`)}</td>
                  <td className="extra">{asset.os ?? <span className="text-muted">–</span>}</td>
                  <td className="extra">
                    {asset.serviceSlug ? <SectionLink href={`/services/${asset.serviceSlug}`} className="block w-fit py-0.5 hover:underline">{asset.serviceName}</SectionLink> : null}
                    <span className="text-[13px] text-muted">{asset.ownerTeam ?? (asset.serviceSlug ? null : "–")}</span>
                  </td>
                  <td>
                    {asset.status !== "active" ? <span className="text-[13px] text-muted">{t(`as.status.${asset.status}`)}</span> : null}
                    <AssetIssues issues={asset.issues} t={t} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <Pager path="/assets" params={params} page={page} hasNext={found.length > page * PER_PAGE} t={t} />
      {canWrite ? (
        <Panel as="section" className="p-4">
          <details>
            <summary className="cursor-pointer text-[14px] font-semibold">{t("as.report")}</summary>
            <p className="my-3 max-w-[80ch] text-[14px] text-muted">{t("as.reportHint")}</p>
            <CodeBlock>{REPORT(baseUrl())}</CodeBlock>
          </details>
        </Panel>
      ) : null}
    </div>
  );
}
