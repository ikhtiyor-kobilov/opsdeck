import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AssetIssues } from "@/components/asset-issues";
import { EditAsset } from "@/components/asset-manager";
import { BackLink } from "@/components/back-link";
import { BackupHealthChip } from "@/components/backup-health";
import { MonitorStateChip } from "@/components/monitor-state";
import { SectionLink } from "@/components/section-link";
import { Time } from "@/components/time";
import { Chip, Facts, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listAssets } from "@/lib/ops/assets";
import { listBackupJobs } from "@/lib/ops/backups";
import { listMonitors } from "@/lib/ops/monitors";
import { listServiceOptions } from "@/lib/queries";
import { hasPermission } from "@/lib/rbac";
import { sectionsFor } from "@/lib/settings";
import { isId } from "@/lib/utils";

type Props = { params: Promise<{ id: string }> };
const load = async (raw: string) => (isId(Number(raw)) ? (await listAssets({ id: Number(raw) }))[0] : undefined);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSection("assets");
  return { title: (await load((await params).id))?.name };
}

export default async function AssetPage({ params }: Props) {
  const [{ t }, user, { id }] = await Promise.all([getI18n(), requireSection("assets"), params]);
  const asset = await load(id);
  if (!asset) notFound();
  const canWrite = hasPermission(user.role, "asset:write");
  const open = await sectionsFor(user.role);
  const [monitors, backups, services] = await Promise.all([open.has("monitors") ? listMonitors({ assetId: asset.id }) : [], open.has("backups") ? listBackupJobs({ assetId: asset.id }) : [], canWrite ? listServiceOptions() : []]);
  const size = [asset.cpuCores ? `${asset.cpuCores} vCPU` : null, asset.memoryMb ? `${Math.round(asset.memoryMb / 102.4) / 10} GB RAM` : null, asset.diskGb ? `${asset.diskGb} GB` : null].filter(Boolean).join(", ");
  const empty = (text: string) => <p className="px-4 py-4 text-[14px] text-muted">{text}</p>;

  return (
    <div className="space-y-4">
      <BackLink href="/assets">{t("nav.assets")}</BackLink>
      <PageHeader title={asset.name} description={[t(`as.kind.${asset.kind}`), t(`env.${asset.environment}`), t(`as.status.${asset.status}`)].join(", ")} actions={canWrite ? <EditAsset asset={asset} services={services} canDelete={hasPermission(user.role, "content:delete")} /> : null} />
      <AssetIssues issues={asset.issues} t={t} />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_1fr]">
        <Panel as="section" className="p-4">
          <Facts
            items={[
              [t("as.addresses"), asset.addresses.length ? <span key="a" className="figure">{asset.addresses.join(", ")}</span> : null],
              [t("as.os"), asset.os],
              [t("as.size"), size],
              [t("as.provider"), asset.provider],
              [t("as.location"), asset.location],
              [t("as.serial"), asset.serial ? <span key="s" className="figure">{asset.serial}</span> : null],
              [t("common.service"), asset.serviceSlug ? <SectionLink key="v" href={`/services/${asset.serviceSlug}`} className="link">{asset.serviceName}</SectionLink> : null],
              [t("as.ownerTeam"), asset.ownerTeam],
              [t("as.supportEndsOn"), asset.supportEndsOn ? asset.supportEndsOn.split("-").reverse().join(".") : null],
              [t("as.patchedAt"), asset.patchedAt ? <Time key="p" value={asset.patchedAt} style="date" /> : null],
              [t("as.pending"), asset.pendingUpdates],
              [t("as.reportedAt"), asset.reportedAt ? <Time key="r" value={asset.reportedAt} style="relative" /> : null],
              [t("rb.field.tags"), asset.tags.length ? <span key="t" className="flex flex-wrap gap-1">{asset.tags.map((tag) => <Chip key={tag} className="bg-surface-2 ring-line-strong/60">{tag}</Chip>)}</span> : null],
              [t("ch.note"), asset.notes ? <span key="n" className="whitespace-pre-wrap">{asset.notes}</span> : null],
            ]}
          />
        </Panel>
        <div className="space-y-4">
          {open.has("monitors") ? (
            <Panel as="section">
              <PanelHeader title={t("nav.monitors")} />
              {monitors.length === 0 ? empty(t("as.noMonitors")) : null}
              <ul className="divide-y divide-line">
                {monitors.map((monitor) => (
                  <li key={monitor.id}>
                    <SectionLink href={`/monitors/${monitor.id}`} className="row text-[14px]">
                      <span className="min-w-0 flex-1 truncate">{monitor.name}</span>
                      <MonitorStateChip monitor={monitor} t={t} />
                    </SectionLink>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {open.has("backups") ? (
            <Panel as="section">
              <PanelHeader title={t("nav.backups")} />
              {backups.length === 0 ? empty(t("as.noBackups")) : null}
              <ul className="divide-y divide-line">
                {backups.map((job) => (
                  <li key={job.id}>
                    <SectionLink href={`/backups?open=${job.id}#backup-${job.id}`} className="row text-[14px]">
                      <span className="min-w-0 flex-1 truncate">{job.name}</span>
                      <BackupHealthChip health={job.health} active={job.active} t={t} />
                    </SectionLink>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
