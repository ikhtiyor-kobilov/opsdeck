import type { Metadata } from "next";
import { Check, X } from "lucide-react";
import { BackupHealthChip } from "@/components/backup-health";
import { BackupActions, NewBackup } from "@/components/backup-manager";
import { SectionLink } from "@/components/section-link";
import { Time } from "@/components/time";
import { EmptyState, Facts, PageHeader, Panel, Readouts, Sparkline } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { getI18n } from "@/lib/i18n";
import { listAssetOptions } from "@/lib/ops/assets";
import { backupChecks } from "@/lib/ops/backup-rules";
import { listBackupJobs } from "@/lib/ops/backups";
import { listRunbookOptions, listServiceOptions } from "@/lib/queries";
import { localizeDetail } from "@/lib/record-texts";
import { hasPermission } from "@/lib/rbac";
import { cn, formatBytes, formatSeconds } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.backups") };
}

export default async function BackupsPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const [{ t, locale }, user, jobs, { open }] = await Promise.all([getI18n(), requireSection("backups"), listBackupJobs(), searchParams]);
  const canManage = hasPermission(user.role, "backup:manage");
  const [services, assets, runbooks] = canManage ? await Promise.all([listServiceOptions(), listAssetOptions(), listRunbookOptions()]) : [[], [], []];
  const choices = { services, assets, runbooks, origin: baseUrl() };
  const active = jobs.filter((job) => job.active);
  const count = (health: string) => active.filter((job) => job.health === health).length;
  const noOffsite = active.filter((job) => !job.offsite).length;

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.backups")} description={t("bk.description")} actions={canManage ? <NewBackup {...choices} /> : null} />
      {jobs.length === 0 ? (
        <Panel>
          <EmptyState title={t("bk.none")} description={t("bk.noneHint")} />
        </Panel>
      ) : (
        <Readouts
          items={[
            { label: t("bk.protected"), value: `${count("ok")}/${active.length}` },
            { label: t("bk.failing"), value: count("failed") + count("overdue"), tone: count("failed") + count("overdue") > 0 ? "danger" : "default" },
            { label: t("bk.health.untested"), value: count("untested"), tone: count("untested") > 0 ? "warn" : "default" },
            { label: t("bk.noOffsite"), value: noOffsite, tone: noOffsite > 0 ? "warn" : "default" },
          ]}
        />
      )}
      <ul className="grid items-start gap-4 xl:grid-cols-2">
        {jobs.map((job) => {
          const checks = backupChecks(job);
          const last = job.runs[0];
          const good = job.runs.filter((run) => run.ok);
          const sizes = good.map((run) => run.size).filter((size) => size !== null).reverse();
          const slow = job.rtoMinutes !== null && job.restoreMinutes !== null && job.restoreMinutes > job.rtoMinutes;
          return (
            <Panel as="li" key={job.id} className={cn(!job.active && "opacity-75", open === String(job.id) && "border-accent")}>
              <div id={`backup-${job.id}`} className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
                <div className="min-w-0">
                  <h2 className="flex flex-wrap items-center gap-2.5 text-[16px]">
                    {job.name} <BackupHealthChip health={job.health} active={job.active} t={t} />
                  </h2>
                  <p className="mt-0.5 text-[13px] text-muted">{[job.method, job.destination].filter(Boolean).join(" → ")}</p>
                </div>
                {sizes.length > 1 ? (
                  <span className="flex items-center gap-2 text-accent" title={t("bk.sizeTrend")}>
                    <Sparkline data={sizes} />
                    <span className="figure text-[13px] text-ink">{formatBytes(sizes.at(-1)!)}</span>
                  </span>
                ) : null}
              </div>
              {last && !last.ok && last.message ? <p className="border-b border-line bg-fire/8 px-4 py-2 text-[14px] text-danger">{localizeDetail(last.message, locale, t)}</p> : null}
              <div className="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2">
                <Facts
                  items={[
                    [t("bk.lastGood"), job.lastSuccessAt ? <Time key="l" value={job.lastSuccessAt} style="relative" /> : t("bk.never")],
                    ["RPO", t("time.hours", { count: job.rpoHours })],
                    [t("bk.lasted"), good[0]?.duration ? formatSeconds(good[0].duration) : null],
                    [t("bk.retentionDays"), job.retentionDays],
                    [t("common.service"), job.serviceSlug ? <SectionLink key="s" href={`/services/${job.serviceSlug}`} className="link">{job.serviceName}</SectionLink> : null],
                    [t("mon.asset"), job.assetId ? <SectionLink key="a" href={`/assets/${job.assetId}`} className="link">{job.assetName}</SectionLink> : null],
                  ]}
                />
                <Facts
                  items={[
                    [t("bk.restored"), job.restoreTestedAt ? <span key="r"><Time value={job.restoreTestedAt} style="date" />{job.restoreTestedByName ? `, ${job.restoreTestedByName}` : ""}</span> : t("bk.never")],
                    ["RTO", job.rtoMinutes === null && job.restoreMinutes === null ? null : <span key="o" className={slow ? "text-danger" : undefined}>{t("bk.rtoActual", { actual: job.restoreMinutes ?? "–", goal: job.rtoMinutes ?? "–" })}</span>],
                    [t("bk.runbook"), job.runbookSlug ? <SectionLink key="b" href={`/runbooks/${job.runbookSlug}`} className="link">{job.runbookTitle}</SectionLink> : <span key="n" className="text-warn">{t("bk.noRunbook")}</span>],
                  ]}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line px-4 py-2.5">
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                  {(Object.entries(checks) as [keyof typeof checks, boolean][]).map(([key, passed]) => (
                    <li key={key} className={cn("flex items-center gap-1.5", !passed && "text-muted")}>
                      {passed ? <Check size={14} className="text-ok" aria-label={t("common.yes")} /> : <X size={14} className="text-warn" aria-label={t("bk.no")} />} {t(`bk.check.${key}`)}
                    </li>
                  ))}
                </ul>
                {canManage ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <BackupActions job={job} {...choices} />
                  </span>
                ) : null}
              </div>
            </Panel>
          );
        })}
      </ul>
    </div>
  );
}
