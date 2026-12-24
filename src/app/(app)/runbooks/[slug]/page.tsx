import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { CodeCopy } from "@/components/code-copy";
import { ActionButton } from "@/components/form";
import { PrintButton } from "@/components/print-button";
import { RedirectingDelete } from "@/components/redirecting-delete";
import { RunChecklist, RunLauncher } from "@/components/run-mode";
import { SectionLink } from "@/components/section-link";
import { Time } from "@/components/time";
import { TrackChip } from "@/components/track";
import { Chip, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { calloutLabels, parseRunSteps, renderMarkdown } from "@/lib/markdown";
import { getRunbook } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { sectionsFor } from "@/lib/settings";
import { INCIDENT_STATUS, RUNBOOK_STATUS, SEVERITY, cn } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ version?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSection("runbooks");
  const data = await getRunbook((await params).slug);
  return { title: data?.runbook.title };
}

/** Instructions nobody has touched for this long are pointed out before they are trusted. */
const STALE_AFTER_MS = 180 * 86_400_000;

export default async function RunbookPage({ params, searchParams }: Props) {
  const [{ t }, { slug }, { version }, user] = await Promise.all([getI18n(), params, searchParams, requireSection("runbooks")]);
  const data = await getRunbook(slug);
  if (!data) notFound();
  const open = await sectionsFor(user.role);
  const { runbook } = data;
  const old = version && Number(version) !== runbook.version ? data.revisions.find((revision) => String(revision.version) === version) : undefined;
  const shown = old ?? runbook;
  const steps = parseRunSteps(runbook.body);
  const canPublish = canWrite(user, "runbook:publish");
  const canEdit = canWrite(user) && (runbook.status !== "published" || canPublish);
  const canRun = canWrite(user, "runbook:run");
  const activeRun = data.runHistory.find((run) => run.status === "running");
  const stale = runbook.status === "published" && new Date().getTime() - runbook.updatedAt.getTime() > STALE_AFTER_MS;

  return (
    <div className="space-y-4">
      <BackLink href="/runbooks">{t("nav.runbooks")}</BackLink>
      <PageHeader
        title={shown.title}
        description={shown.summary}
        actions={
          <>
            <PrintButton />
            {canEdit ? (
              <Link href={`/runbooks/${runbook.slug}/edit`} className="btn btn-ghost">
                <Pencil size={15} /> {t("common.edit")}
              </Link>
            ) : null}
            {canWrite(user, "content:delete") ? <RedirectingDelete url={`/api/runbooks/${runbook.id}`} to="/runbooks" /> : null}
          </>
        }
      />

      {old ? (
        <div className="notice flex flex-wrap items-center gap-3">
          <p className="flex-1">{t("rb.viewingOld", { version: old.version, current: runbook.version })}</p>
          <Link href={`/runbooks/${runbook.slug}`} className="btn btn-ghost btn-sm">
            {t("rb.showCurrent")}
          </Link>
          {canEdit ? (
            <ActionButton url={`/api/runbooks/${runbook.id}`} method="PATCH" body={{ title: old.title, summary: old.summary, body: old.body, revisionNote: `Restored version ${old.version}` }} confirm={t("rb.restoreAsk")} toast={t("rb.restored")} className="btn btn-primary btn-sm">
              {t("rb.restore")}
            </ActionButton>
          ) : null}
        </div>
      ) : null}
      {stale && !old ? <p className="notice">{t("rb.stale")}</p> : null}

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_330px]">
        <div className="space-y-4">
          {activeRun && !old ? <RunChecklist run={activeRun} editable={canRun} /> : null}
          <Panel as="article">
            <div className="md px-5 py-5" dangerouslySetInnerHTML={{ __html: renderMarkdown(shown.body, calloutLabels(t)) }} />
            <CodeCopy />
          </Panel>
        </div>

        <aside className="space-y-4">
          {!activeRun && runbook.status === "published" && canRun && steps.length > 0 ? (
            <Panel className="no-print p-4">
              <RunLauncher runbookId={runbook.id} />
              <p className="mt-2.5 text-[13.5px] text-muted">{t("rb.runHint", { count: steps.length })}</p>
            </Panel>
          ) : null}
          <Panel as="section">
            <PanelHeader title={t("common.details")} />
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-4 py-4 text-[14px]">
              <dt className="label">{t("common.status")}</dt>
              <dd>
                <Chip className={RUNBOOK_STATUS[runbook.status].className}>{t(`rb.status.${runbook.status}`)}</Chip>
              </dd>
              {runbook.track ? (
                <>
                  <dt className="label">{t("rb.field.track")}</dt>
                  <dd>
                    <Link href={`/runbooks?track=${runbook.track}`}>
                      <TrackChip track={runbook.track} label={t(`track.${runbook.track}`)} />
                    </Link>
                  </dd>
                </>
              ) : null}
              {data.serviceSlug ? (
                <>
                  <dt className="label">{t("common.service")}</dt>
                  <dd>
                    <SectionLink href={`/services/${data.serviceSlug}`} className="link">
                      {data.serviceName}
                    </SectionLink>
                  </dd>
                </>
              ) : null}
              <dt className="label">{t("rb.duration")}</dt>
              <dd>{t("rb.minutes", { count: runbook.estimatedMinutes })}</dd>
              <dt className="label">{t("rb.author")}</dt>
              <dd>{data.authorName ?? "–"}</dd>
              <dt className="label">{t("common.updated")}</dt>
              <dd>
                <Time value={runbook.updatedAt} />
              </dd>
              {runbook.lastRunAt ? (
                <>
                  <dt className="label">{t("rb.lastRun")}</dt>
                  <dd>
                    <Time value={runbook.lastRunAt} />
                  </dd>
                </>
              ) : null}
            </dl>
            {runbook.tags.length > 0 ? (
              <p className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line px-4 py-3 text-[14px]">
                {runbook.tags.map((tag) => (
                  <Link key={tag} href={`/runbooks?tag=${encodeURIComponent(tag)}`} className="link">
                    {tag}
                  </Link>
                ))}
              </p>
            ) : null}
          </Panel>
          {data.runHistory.length > 0 ? (
            <Panel as="section" className="no-print">
              <PanelHeader title={t("rb.recentRuns")} />
              <ul className="divide-y divide-line">
                {data.runHistory.map((run) => (
                  <li key={run.id} className="flex items-center gap-3 px-4 py-2.5 text-[14px]">
                    <span className="figure text-[14.5px]">
                      {run.steps.filter((step) => step.done).length}/{run.steps.length}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {run.startedByName ?? "–"}
                      <span className="block text-[13px] text-muted">
                        <Time value={run.startedAt} />
                      </span>
                    </span>
                    <span className={cn(run.status === "completed" ? "text-ok" : run.status === "aborted" ? "text-danger" : "text-accent")}>{t(`rb.run.${run.status}`)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {open.has("incidents") && data.relatedIncidents.length > 0 ? (
            <Panel as="section" className="no-print">
              <PanelHeader title={t("rb.usedIn")} />
              <ul className="divide-y divide-line">
                {data.relatedIncidents.map((incident) => (
                  <li key={incident.id}>
                    <Link href={`/incidents/${incident.id}`} className="flex items-center gap-3 px-4 py-2.5 text-[14px] hover:bg-surface-2">
                      <Chip className={SEVERITY[incident.severity].className}>{SEVERITY[incident.severity].label}</Chip>
                      <span className="min-w-0 flex-1 truncate">{incident.title}</span>
                      <span className={INCIDENT_STATUS[incident.status].text}>{t(`status.${incident.status}`)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {data.revisions.length > 1 ? (
            <Panel as="section" className="no-print">
              <PanelHeader title={t("rb.versions")} />
              <ol className="divide-y divide-line">
                {data.revisions.map((revision) => (
                  <li key={revision.id}>
                    <Link href={`/runbooks/${runbook.slug}?version=${revision.version}`} aria-current={revision.version === shown.version ? "true" : undefined} className={cn("flex gap-3 px-4 py-2.5 text-[14px] hover:bg-surface-2", revision.version === shown.version && "bg-surface-2")}>
                      <span className="figure w-7 text-[14.5px]">{revision.version}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{revision.note ?? t("rb.noNote")}</span>
                        <span className="block text-[13px] text-muted">
                          {revision.editorName ?? "–"}, <Time value={revision.createdAt} />
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
