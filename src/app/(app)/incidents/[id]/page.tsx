import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { IncidentAttachments, IncidentEdit, IncidentStages, RelatedIncidents, StatusStepper, UpdateComposer } from "@/components/incident-console";
import { DeploymentStatusChip } from "@/components/deployment-list";
import { MarkCause } from "@/components/deployment-manager";
import { Postmortem } from "@/components/postmortem";
import { RunChecklist, RunLauncher } from "@/components/run-mode";
import { SectionLink } from "@/components/section-link";
import { TaskComposer } from "@/components/task-manager";
import { Elapsed, Time } from "@/components/time";
import { Avatar, Chip, Panel, PanelHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { loadCatalogue } from "@/lib/ops/catalogue";
import { suspectsFor } from "@/lib/ops/deployments";
import { dependenciesOf, dependentsOf } from "@/lib/ops/health";
import { onCallNow } from "@/lib/ops/oncall-store";
import { getPostmortem } from "@/lib/ops/postmortems";
import { alertText } from "@/lib/ops/service-board";
import { listIncidentAlerts, listMemberOptions, listTasks } from "@/lib/ops/queries";
import { getIncident, listIncidentOptions, listRunbookOptions, listServiceOptions } from "@/lib/queries";
import { canWrite, hasPermission } from "@/lib/rbac";
import { localizeRecord } from "@/lib/record-texts";
import { sectionsFor } from "@/lib/settings";
import { ALERT_STATUS, INCIDENT_STATUS, SEVERITY, cn, isId } from "@/lib/utils";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSection("incidents");
  const id = Number((await params).id);
  const data = isId(id) ? await getIncident(id) : null;
  return { title: data ? `${data.incident.ref} ${data.incident.title}` : undefined };
}

export default async function IncidentPage({ params }: Props) {
  const id = Number((await params).id);
  if (!isId(id)) notFound();
  const [{ t, locale }, user, data] = await Promise.all([getI18n(), requireSection("incidents"), getIncident(id)]);
  if (!data) notFound();
  const open = await sectionsFor(user.role);

  const { incident } = data;
  const editable = canWrite(user, "incident:command");
  const canEditCore = editable && (hasPermission(user.role, "incident:edit-core") || user.id === incident.commanderId);
  const canRun = canWrite(user, "runbook:run");
  const canTask = canWrite(user, "task:manage");
  const [followUps, alerts, members, services, runbookOptions, incidentOptions, postmortem, catalogue] = await Promise.all([
    listTasks({ incidentId: id }),
    listIncidentAlerts(id),
    listMemberOptions(),
    canEditCore ? listServiceOptions() : [],
    canEditCore ? listRunbookOptions() : [],
    editable ? listIncidentOptions(id) : [],
    getPostmortem(id),
    loadCatalogue(),
  ]);
  const serviceOf = (serviceId: number) => catalogue.services.find((row) => row.service.id === serviceId);
  const own = incident.serviceId ? serviceOf(incident.serviceId) : undefined;
  const affected = own ? dependentsOf(own.service.id, catalogue.edges).flatMap((serviceId) => serviceOf(serviceId) ?? []) : [];
  const [suspects, duty] = await Promise.all([
    own && open.has("deployments") ? suspectsFor(incident, [own.service.id, ...dependenciesOf(own.service.id, catalogue.edges)]) : [],
    own?.service.scheduleId ? onCallNow(new Date(), own.service.scheduleId) : [],
  ]);
  const onDuty = members.find((member) => member.id === duty[0]?.current?.userId);
  const commanders = members.filter((member) => hasPermission(member.role, "incident:command"));
  const running = data.activeRuns.some((run) => run.status === "running");

  return (
    <div className="space-y-4">
      <BackLink href="/incidents">{t("inc.title")}</BackLink>

      <Panel className="overflow-hidden">
        <div className={cn("h-0.5", INCIDENT_STATUS[incident.status].dot)} />
        <div className="space-y-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
            <div className="min-w-0 flex-1 basis-80">
              <div className="flex items-center gap-3">
                <Chip className={SEVERITY[incident.severity].className}>{SEVERITY[incident.severity].label}</Chip>
                <span className="figure text-[14px] text-muted">{incident.ref}</span>
              </div>
              <h1 className="mt-2 text-[clamp(18px,1.8vw,22px)]">{incident.title}</h1>
              {incident.summary ? <p className="mt-2 max-w-[72ch] whitespace-pre-line text-[14px] text-muted">{incident.summary}</p> : null}
            </div>
            <div className="flex items-start gap-4 max-sm:w-full max-sm:justify-between">
              <div className="sm:text-right">
                <Elapsed since={incident.detectedAt} until={incident.resolvedAt} className={cn("figure block text-[34px] leading-none", incident.status !== "resolved" && "text-danger")} />
                <p className="mt-1 text-[13px] text-muted">
                  {t("inc.detected")} <Time value={incident.detectedAt} />
                  {incident.resolvedAt ? (
                    <>
                      , {t("inc.resolved")} <Time value={incident.resolvedAt} />
                    </>
                  ) : null}
                </p>
              </div>
              {canEditCore ? (
                <IncidentEdit
                  incidentId={id}
                  summary={incident.summary ?? ""}
                  core={{ title: incident.title, severity: incident.severity, serviceId: incident.serviceId, commanderId: incident.commanderId, runbookId: incident.runbookId, detectedAt: incident.detectedAt.toISOString() }}
                  services={services}
                  runbooks={runbookOptions}
                  commanders={commanders}
                />
              ) : null}
            </div>
          </div>
          {editable ? <StatusStepper incidentId={id} current={incident.status} /> : <Chip className={INCIDENT_STATUS[incident.status].className}>{t(`status.${incident.status}`)}</Chip>}
        </div>
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          {data.activeRuns.map((run) => (
            <RunChecklist key={run.id} run={run} title={run.runbookTitle} editable={canRun} />
          ))}

          <Panel as="section">
            <PanelHeader title={t("inc.timeline")} />
            <div className="border-b border-line px-4 py-3">
              <IncidentStages detectedAt={incident.detectedAt} resolvedAt={incident.resolvedAt} updates={data.updates} />
            </div>
            {editable ? <UpdateComposer incidentId={id} currentStatus={incident.status} /> : null}
            <ol className="divide-y divide-line">
              {data.updates.map((update) => (
                <li key={update.id} className="flex gap-3.5 px-4 py-3">
                  <Avatar name={update.authorName} accent={update.authorAccent} size={30} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-[14px] font-semibold">{update.authorName ?? t("common.system")}</span>
                      {update.status ? <span className={cn("text-[13px] font-medium", INCIDENT_STATUS[update.status].text)}>{t(`status.${update.status}`)}</span> : null}
                      <Time value={update.createdAt} className="figure ml-auto text-[13px] text-muted" />
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-[14px]">{localizeRecord(update.body, locale, t)}</p>
                  </div>
                </li>
              ))}
              {data.updates.length === 0 ? <li className="px-4 py-5 text-[14px] text-muted">{t("inc.noUpdates")}</li> : null}
            </ol>
          </Panel>

          <Panel as="section">
            <div id="postmortem" />
            <PanelHeader title={t("inc.postmortem")} />
            <Postmortem
              incidentId={id}
              editable={canWrite(user, "postmortem:write")}
              resolved={incident.status === "resolved"}
              status={postmortem?.status ?? null}
              text={{
                summary: postmortem?.summary ?? "",
                impact: postmortem?.impact || (incident.impact ?? ""),
                rootCause: incident.rootCause ?? "",
                contributingFactors: postmortem?.contributingFactors ?? "",
                resolution: incident.resolution ?? "",
                wentWell: postmortem?.wentWell ?? "",
                wentWrong: postmortem?.wentWrong ?? "",
              }}
            />
          </Panel>
        </div>

        <aside className="space-y-4">
          <Panel>
            <dl className="divide-y divide-line text-[14px]">
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <dt className="label">{t("inc.commander")}</dt>
                <dd className="flex items-center gap-2">
                  {data.commanderName ? <Avatar name={data.commanderName} accent={data.commanderAccent} size={22} /> : null}
                  {data.commanderName ?? t("inc.noCommander")}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <dt className="label">{t("common.service")}</dt>
                <dd>
                  {data.serviceSlug ? (
                    <SectionLink href={`/services/${data.serviceSlug}`} className="link">
                      {data.serviceName}
                    </SectionLink>
                  ) : (
                    t("inc.unassignedService")
                  )}
                </dd>
              </div>
              {duty.length > 0 ? (
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <dt className="label">{t("oc.now")}</dt>
                  <dd className={cn("flex items-center gap-2", !onDuty && "text-danger")}>
                    {onDuty ? <Avatar name={onDuty.name} accent={onDuty.accent} size={22} /> : null}
                    {onDuty?.name ?? t("oc.nobody")}
                  </dd>
                </div>
              ) : null}
              {affected.length > 0 ? (
                <div className="px-4 py-2.5">
                  <dt className="label">{t("svcs.blast")}</dt>
                  <dd className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    {affected.map(({ service }) => (
                      <SectionLink key={service.id} href={`/services/${service.slug}`} className="link">
                        {service.name}
                      </SectionLink>
                    ))}
                  </dd>
                </div>
              ) : null}
            </dl>
          </Panel>

          {suspects.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("inc.suspects")} subtitle={t("inc.suspectsHint")} />
              <ul className="divide-y divide-line">
                {suspects.map((row) => (
                  <li key={row.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5", row.incidentId === id && "bg-fire/8")}>
                    <span className="min-w-0 flex-1 basis-40">
                      <span className="block truncate text-[14px] font-medium">
                        {row.serviceName} <span className="figure font-normal">{row.version}</span>
                      </span>
                      <Time value={row.startedAt} className="block text-[13px] text-muted" />
                    </span>
                    {row.status === "succeeded" ? null : <DeploymentStatusChip status={row.status} t={t} />}
                    {canWrite(user, "deployment:write") ? <MarkCause id={row.id} incidentId={id} marked={row.incidentId === id} /> : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel as="section">
            <PanelHeader title={t("inc.attachedRunbook")} />
            <div className="space-y-3 p-4">
              {data.runbookSlug ? (
                <>
                  <SectionLink href={`/runbooks/${data.runbookSlug}`} className="link inline-block text-[14px]">
                    {data.runbookTitle}
                  </SectionLink>
                  {canRun && !running && incident.status !== "resolved" ? <RunLauncher runbookId={incident.runbookId!} incidentId={id} label={t("inc.executeAgainst")} /> : null}
                </>
              ) : (
                <p className="text-[14px] text-muted">{t("inc.runbookNone")}</p>
              )}
            </div>
          </Panel>

          {open.has("alerts") && alerts.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("nav.alerts")} />
              <ul className="divide-y divide-line">
                {alerts.map((alert) => (
                  <li key={alert.id}>
                    <Link href={`/alerts?state=all&focus=${alert.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                      <span className="min-w-0 flex-1 text-[14px]">{alertText(alert.title, alert.source, locale, t)}</span>
                      <Chip className={ALERT_STATUS[alert.status]}>{t(`al.status.${alert.status}`)}</Chip>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {open.has("tasks") ? (
            <Panel as="section">
              <PanelHeader title={t("inc.followUps")} />
              {followUps.length === 0 ? <p className="px-4 py-3 text-[14px] text-muted">{t("inc.noFollowUps")}</p> : null}
              <ul className="divide-y divide-line">
                {followUps.map((task) => (
                  <li key={task.id}>
                    <Link href={`/tasks?open=${task.id}`} className="block px-4 py-2.5 hover:bg-surface-2">
                      <span className={cn("block text-[14px]", task.status === "done" && "text-muted line-through")}>{task.title}</span>
                      <span className="block text-[13px] text-muted">
                        {task.ref}, {task.assigneeName ?? t("tk.unassigned")}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {canTask ? <TaskComposer defaults={{ kind: "followup", incidentId: id, serviceId: incident.serviceId }} members={members} /> : null}
            </Panel>
          ) : null}

          <Panel as="section">
            <PanelHeader title={t("inc.attachments")} />
            <IncidentAttachments incidentId={id} editable={editable} attachments={data.attachments} />
          </Panel>

          <Panel as="section">
            <PanelHeader title={t("inc.related")} />
            <RelatedIncidents incidentId={id} editable={editable} duplicateOf={data.duplicateOf} duplicates={data.duplicates} links={data.links} options={incidentOptions} />
          </Panel>
        </aside>
      </div>
    </div>
  );
}
