import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  ClipboardList,
  Clock,
  FileText,
  Link2,
  Paperclip,
  Siren,
  User,
} from "lucide-react";
import { Avatar, Chip, Panel, PanelHeader, PageHeader } from "@/components/ui";
import { Elapsed } from "@/components/elapsed";
import {
  ActionItems,
  IncidentAttachments,
  IncidentEditForm,
  IncidentGanttTimeline,
  PostmortemEditor,
  RelatedIncidents,
  SeveritySwitcher,
  StatusStepper,
  UpdateComposer,
} from "@/components/incident-console";
import { RunChecklist, RunLauncher } from "@/components/run-mode";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import {
  getIncident,
  listIncidentOptions,
  listRunbookOptions,
  listServiceOptions,
  listTeam,
} from "@/lib/queries";
import { getI18n } from "@/lib/i18n";
import {
  INCIDENT_STATUS,
  SEVERITY,
  durationBetween,
  formatDateTime,
  relativeTime,
} from "@/lib/utils";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const data = await getIncident(Number(id));
  return { title: data ? `${data.incident.ref} · ${data.incident.title}` : "Incident not found" };
}

export const dynamic = "force-dynamic";

export default async function IncidentDetailPage({ params }: Props) {
  const { t } = await getI18n();
  const { id } = await params;
  const incidentId = Number(id);
  if (!Number.isInteger(incidentId)) notFound();

  const [user, data] = await Promise.all([getCurrentUser(), getIncident(incidentId)]);
  if (!data) notFound();

  const { incident } = data;
  const editable = canWrite(user);
  const canEditCore =
    !!user && (hasPermission(user.role, "incident:edit-core") || user.id === incident.commanderId);
  const openActions = data.actions.filter((a) => !a.done).length;

  const [services, runbookOptions, team] = canEditCore
    ? await Promise.all([listServiceOptions(), listRunbookOptions(), listTeam()])
    : [[], [], []];
  const incidentOptions = editable ? await listIncidentOptions(incident.id) : [];
  const commanders = team
    .filter((member) => member.active && member.role !== "viewer")
    .map((member) => ({ id: member.id, name: member.name }));

  return (
    <div className="space-y-6">
      <Link
        href="/incidents"
        className="inline-flex items-center gap-2 text-xs text-faint transition hover:text-muted"
      >
        <ArrowLeft size={13} /> All incidents
      </Link>

      <div className="relative overflow-hidden rounded-[20px] border border-line bg-gradient-to-b from-surface-2 to-surface p-6">
        <div className="pointer-events-none absolute inset-0 aurora opacity-40" />
        <div className="relative space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Chip className={SEVERITY[incident.severity].className} dot={SEVERITY[incident.severity].dot}>
              {SEVERITY[incident.severity].label} · {SEVERITY[incident.severity].title}
            </Chip>
            <Chip className={INCIDENT_STATUS[incident.status].className} dot={INCIDENT_STATUS[incident.status].dot}>
              {INCIDENT_STATUS[incident.status].label}
            </Chip>
            <span className="font-mono text-[11px] text-faint">{incident.ref}</span>
          </div>

          <PageHeader
            title={incident.title}
            description={incident.summary ?? undefined}
            actions={
              <div className="text-right">
                <p className="label">Elapsed</p>
                <p className="font-mono text-[26px] leading-none font-semibold text-accent tabular-nums">
                  <Elapsed since={incident.detectedAt} until={incident.resolvedAt} />
                </p>
                <p className="mt-1.5 font-mono text-[10.5px] text-faint">
                  detected {formatDateTime(incident.detectedAt)} UTC
                  {incident.resolvedAt
                    ? ` · resolved ${formatDateTime(incident.resolvedAt)} UTC`
                    : ""}
                </p>
              </div>
            }
          />

          {editable ? (
            <div className="flex flex-col gap-4 border-t border-line/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <StatusStepper incidentId={incident.id} current={incident.status} />
              <div className="flex items-center gap-3">
                <span className="label">Severity</span>
                <SeveritySwitcher incidentId={incident.id} current={incident.severity} />
                {canEditCore ? (
                  <IncidentEditForm
                    incidentId={incident.id}
                    title={incident.title}
                    severity={incident.severity}
                    serviceId={incident.serviceId}
                    commanderId={incident.commanderId}
                    runbookId={incident.runbookId}
                    detectedAt={incident.detectedAt}
                    services={services.map((s) => ({ id: s.id, name: s.name }))}
                    runbooks={runbookOptions}
                    commanders={commanders.length ? commanders : [{ id: user!.id, name: user!.name }]}
                  />
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Panel className="overflow-hidden">
            <PanelHeader
              title="Response timeline"
              subtitle={`${data.updates.length} updates · MTTA tracked from first response`}
              icon={<Clock size={15} />}
            />
            <div className="border-b border-line/70 px-5 py-4">
              <IncidentGanttTimeline
                detectedAt={incident.detectedAt}
                resolvedAt={incident.resolvedAt}
                updates={data.updates.map((u) => ({ status: u.status, createdAt: u.createdAt }))}
              />
            </div>
            <ol className="relative px-5 py-4">
              {data.updates.length === 0 ? (
                <li className="py-6 text-center text-[12.5px] text-faint">
                  No updates yet — post the first one to start the clock.
                </li>
              ) : null}
              {data.updates.map((update, index) => (
                <li key={update.id} className="relative flex gap-4 pb-5 last:pb-0">
                  <div className="relative flex flex-col items-center">
                    <Avatar name={update.authorName} size={30} />
                    {index < data.updates.length - 1 ? (
                      <span className="mt-1 w-px flex-1 bg-line" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1 rounded-2xl border border-line/80 bg-canvas-2/60 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-ink">
                        {update.authorName ?? "system"}
                      </span>
                      {update.status ? (
                        <Chip className={INCIDENT_STATUS[update.status].className}>
                          {INCIDENT_STATUS[update.status].label}
                        </Chip>
                      ) : null}
                      <span className="ml-auto font-mono text-[10.5px] text-faint">
                        {relativeTime(update.createdAt)} · {formatDateTime(update.createdAt)}
                      </span>
                    </div>
                    <p className="mt-2 text-[13.5px] leading-relaxed whitespace-pre-wrap text-muted">
                      {update.body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            {editable ? (
              <UpdateComposer incidentId={incident.id} currentStatus={incident.status} />
            ) : null}
          </Panel>

          {data.activeRuns.map((run) => (
            <div key={run.id} className="space-y-2">
              <p className="label flex items-center gap-2">
                <ClipboardList size={12} /> Guided run · {run.runbookTitle}
              </p>
              <RunChecklist
                run={{
                  id: run.id,
                  status: run.status,
                  steps: run.steps,
                  startedAt: run.startedAt,
                  startedByName: run.startedByName,
                }}
              />
            </div>
          ))}

          <Panel className="overflow-hidden">
            <PanelHeader
              title="Postmortem"
              subtitle={
                incident.status === "resolved"
                  ? `Closed in ${durationBetween(incident.detectedAt, incident.resolvedAt)}`
                  : "Available while the incident is open — best written while context is fresh"
              }
              icon={<FileText size={15} />}
            />
            <PostmortemEditor
              incidentId={incident.id}
              rootCause={incident.rootCause ?? ""}
              resolution={incident.resolution ?? ""}
              impact={incident.impact ?? ""}
            />
          </Panel>

          <Panel className="overflow-hidden">
            <PanelHeader
              title="Attachments"
              subtitle={`${data.attachments.length} file(s)`}
              icon={<Paperclip size={14} />}
            />
            <IncidentAttachments incidentId={incident.id} attachments={data.attachments} />
          </Panel>
        </div>

        <aside className="space-y-4">
          <Panel className="p-5">
            <p className="label mb-4">Incident facts</p>
            <dl className="space-y-4 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-faint">
                  <User size={13} /> Commander
                </dt>
                <dd className="flex items-center gap-2">
                  <Avatar name={data.commanderName} size={22} />
                  <span className="text-muted">{data.commanderName ?? "unassigned"}</span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-faint">Service</dt>
                <dd>
                  {data.serviceSlug ? (
                    <Link href={`/services/${data.serviceSlug}`} className="text-accent link-underline">
                      {data.serviceName}
                    </Link>
                  ) : (
                    <span className="text-faint">unassigned</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-faint">Duration</dt>
                <dd className="font-mono text-muted">
                  {durationBetween(incident.detectedAt, incident.resolvedAt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-faint">Opened</dt>
                <dd className="font-mono text-muted">{relativeTime(incident.createdAt)}</dd>
              </div>
            </dl>
            {incident.impact ? (
              <p className="mt-4 rounded-xl border border-line bg-canvas-2/60 p-3 text-[12.5px] leading-relaxed text-muted">
                {incident.impact}
              </p>
            ) : null}
          </Panel>

          <Panel>
            <PanelHeader
              title="Attached runbook"
              icon={<BookOpen size={14} />}
              subtitle={data.runbookTitle ? "Execute as a guided checklist" : "None attached"}
            />
            <div className="p-5">
              {data.runbookSlug && data.runbookTitle ? (
                <>
                  <Link
                    href={`/runbooks/${data.runbookSlug}`}
                    className="text-[13.5px] font-medium text-accent link-underline"
                  >
                    {data.runbookTitle}
                  </Link>
                  {editable ? (
                    <div className="mt-3">
                      <RunLauncher
                        runbookId={incident.runbookId!}
                        incidentId={incident.id}
                        stepCount={99}
                        label="Run against this incident"
                      />
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-[12.5px] leading-relaxed text-faint">
                  Attach a runbook when declaring an incident, or link one from the incident
                  details to execute its checklist here.
                </p>
              )}
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <PanelHeader
              title="Follow-up actions"
              subtitle={openActions > 0 ? `${openActions} open` : "All clear"}
              icon={<Siren size={14} />}
            />
            <ActionItems
              incidentId={incident.id}
              items={data.actions.map((a) => ({
                id: a.id,
                title: a.title,
                owner: a.owner,
                priority: a.priority,
                dueDate: a.dueDate,
                done: a.done,
              }))}
            />
          </Panel>

          <Panel className="overflow-hidden">
            <PanelHeader title="Related incidents" icon={<Link2 size={14} />} />
            <RelatedIncidents
              incidentId={incident.id}
              duplicateOf={data.duplicateOf}
              duplicates={data.duplicates}
              links={data.links}
              options={incidentOptions}
            />
          </Panel>
        </aside>
      </div>
    </div>
  );
}
