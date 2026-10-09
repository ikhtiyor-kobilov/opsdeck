import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  GitBranch,
  History,
  Pencil,
  PlayCircle,
  Siren,
  Tag,
  User,
} from "lucide-react";
import { Avatar, Chip, Panel, PanelHeader, PageHeader } from "@/components/ui";
import { DeleteButton } from "@/components/delete-button";
import { RunChecklist, RunLauncher } from "@/components/run-mode";
import { CodeCopyEnhancer } from "@/components/code-copy";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { getRunbook } from "@/lib/queries";
import { renderMarkdown, parseRunSteps, readingTime } from "@/lib/markdown";
import {
  INCIDENT_STATUS,
  RUNBOOK_STATUS,
  SEVERITY,
  TIERS,
  formatDateTime,
  relativeTime,
} from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getRunbook(slug);
  return { title: data ? data.runbook.title : "Runbook not found" };
}

export const dynamic = "force-dynamic";

export default async function RunbookDetailPage({ params }: Props) {
  const { slug } = await params;
  const [user, data] = await Promise.all([getCurrentUser(), getRunbook(slug)]);
  if (!data) notFound();

  const { runbook } = data;
  const steps = parseRunSteps(runbook.body);
  const html = renderMarkdown(runbook.body);
  const editable = canWrite(user);
  const activeRun = data.runHistory.find((r) => r.status === "running");

  return (
    <div className="space-y-6">
      <Link href="/runbooks" className="inline-flex items-center gap-2 text-xs text-faint transition hover:text-muted">
        <ArrowLeft size={13} /> Runbook library
      </Link>

      <PageHeader
        eyebrow={`${runbook.category} · v${runbook.version}`}
        title={runbook.title}
        description={runbook.summary ?? undefined}
        actions={
          <>
            {editable ? (
              <Link href={`/runbooks/${runbook.slug}/edit`} className="btn btn-ghost">
                <Pencil size={14} /> Edit
              </Link>
            ) : null}
            {editable && user?.role === "admin" ? (
              <DeleteButton
                url={`/api/runbooks/${runbook.id}`}
                confirmText="Delete this runbook"
                redirectTo="/runbooks"
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Chip className={RUNBOOK_STATUS[runbook.status].className} dot={RUNBOOK_STATUS[runbook.status].label === "Published" ? "bg-emerald-400" : undefined}>
              {RUNBOOK_STATUS[runbook.status].label}
            </Chip>
            {data.serviceName ? (
              <Link href={`/services/${data.serviceSlug}`}>
                <Chip className="bg-surface-2 text-muted ring-line">
                  <span className="size-1.5 rounded-full bg-accent" />
                  {data.serviceName}
                  {data.serviceTier ? (
                    <span className="text-faint">· {TIERS[data.serviceTier].label}</span>
                  ) : null}
                </Chip>
              </Link>
            ) : null}
            <Chip className="bg-surface-2 text-muted ring-line">
              <Clock size={11} /> {runbook.estimatedMinutes} min
            </Chip>
            <Chip className="bg-surface-2 text-muted ring-line">
              <GitBranch size={11} /> {readingTime(runbook.body)} min read
            </Chip>
            <Chip className="bg-surface-2 text-muted ring-line">
              <PlayCircle size={11} /> {runbook.runCount} runs
            </Chip>
          </div>

          {activeRun ? (
            <RunChecklist
              run={{
                id: activeRun.id,
                status: activeRun.status,
                steps: activeRun.steps,
                startedAt: activeRun.startedAt,
                startedByName: activeRun.startedByName,
              }}
            />
          ) : null}

          <Panel className="overflow-hidden">
            <article className="md px-6 py-6" dangerouslySetInnerHTML={{ __html: html }} />
            <CodeCopyEnhancer />
          </Panel>

          {data.revisions.length > 0 ? (
            <Panel>
              <PanelHeader
                title="Revision history"
                subtitle={`${data.revisions.length} versions captured`}
                icon={<History size={15} />}
              />
              <ul className="divide-y divide-line/70">
                {data.revisions.map((revision) => (
                  <li key={revision.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="rounded-md bg-surface-2 px-2 py-1 font-mono text-[11px] text-accent ring-1 ring-line">
                      v{revision.version}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] text-muted">{revision.note ?? "Revision saved"}</p>
                      <p className="font-mono text-[10.5px] text-faint">
                        {revision.editorName ?? "unknown"} · {formatDateTime(revision.createdAt)} UTC
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>

        <aside className="space-y-4">
          <Panel className="p-5">
            <p className="label mb-3">Execute</p>
            {steps.length > 0 ? (
              <>
                <p className="mb-3 text-[12.5px] leading-relaxed text-muted">
                  This runbook has {steps.length} checklist steps. Start a guided run to track
                  progress in the audit trail.
                </p>
                <RunLauncher runbookId={runbook.id} stepCount={steps.length} />
              </>
            ) : (
              <p className="text-[12.5px] leading-relaxed text-faint">
                No checklist steps defined. Add <code className="font-mono text-accent">- [ ]</code>{" "}
                items to the body to enable guided execution.
              </p>
            )}
          </Panel>

          <Panel className="p-5">
            <p className="label mb-3">Metadata</p>
            <dl className="space-y-3 text-[12.5px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-1.5 text-faint">
                  <User size={12} /> Author
                </dt>
                <dd className="flex items-center gap-2 text-muted">
                  <Avatar name={data.authorName} size={20} />
                  {data.authorName ?? "unknown"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-faint">Updated</dt>
                <dd className="font-mono text-muted">{relativeTime(runbook.updatedAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-faint">Last run</dt>
                <dd className="font-mono text-muted">{relativeTime(runbook.lastRunAt)}</dd>
              </div>
            </dl>
            {runbook.tags.length > 0 ? (
              <div className="mt-4 border-t border-line/70 pt-4">
                <p className="label mb-2 flex items-center gap-1.5">
                  <Tag size={11} /> Tags
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {runbook.tags.map((tag) => (
                    <Link
                      key={tag}
                      href={`/runbooks?tag=${tag}`}
                      className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[10.5px] text-muted ring-1 ring-line transition hover:text-accent"
                    >
                      #{tag}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </Panel>

          {data.relatedIncidents.length > 0 ? (
            <Panel>
              <PanelHeader title="Used in incidents" icon={<Siren size={14} />} />
              <ul className="divide-y divide-line/70">
                {data.relatedIncidents.map((incident) => (
                  <li key={incident.id}>
                    <Link
                      href={`/incidents/${incident.id}`}
                      className="flex items-center gap-3 px-5 py-3 transition hover:bg-white/[0.03]"
                    >
                      <Chip className={SEVERITY[incident.severity].className}>
                        {SEVERITY[incident.severity].label}
                      </Chip>
                      <span className="min-w-0 flex-1 truncate text-[13px]">{incident.title}</span>
                      <span className="font-mono text-[10px] text-faint">
                        {INCIDENT_STATUS[incident.status].label}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {data.runHistory.length > 0 ? (
            <Panel>
              <PanelHeader title="Recent runs" icon={<PlayCircle size={14} />} />
              <ul className="divide-y divide-line/70">
                {data.runHistory.map((run) => {
                  const done = run.steps.filter((s) => s.done).length;
                  return (
                    <li key={run.id} className="px-5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-mono text-[11.5px] text-muted">
                          {done}/{run.steps.length} steps
                        </span>
                        <span
                          className={
                            run.status === "completed"
                              ? "font-mono text-[11px] text-emerald-300"
                              : run.status === "aborted"
                                ? "font-mono text-[11px] text-rose-300"
                                : "font-mono text-[11px] text-accent"
                          }
                        >
                          {run.status}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[10.5px] text-faint">
                        {run.startedByName ?? "unknown"} · {relativeTime(run.startedAt)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
