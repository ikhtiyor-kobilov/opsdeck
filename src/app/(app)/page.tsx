import { Fragment, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, Plus } from "lucide-react";
import { AlertActions } from "@/components/alert-actions";
import { AuroraScene } from "@/components/aurora-scene";
import { NoteComposer } from "@/components/note-manager";
import { SectionIcon } from "@/components/section-icon";
import { ServiceBoard } from "@/components/service-board";
import { Elapsed, Time } from "@/components/time";
import { TrackIcon } from "@/components/track";
import { Chip, EmptyState, Panel, PanelHeader, Readouts } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listNotes, listPapers, listSheets } from "@/lib/knowledge/queries";
import { getDeck } from "@/lib/ops/queries";
import { serviceTiles, sourceName } from "@/lib/ops/service-board";
import { hasPermission } from "@/lib/rbac";
import type { SectionKey } from "@/lib/sections";
import { getSettings, sectionsFor } from "@/lib/settings";
import { ALERT_SEVERITY, CHANGE_STATUS, INCIDENT_STATUS, SEVERITY, cn, formatSeconds } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.deck") };
}

const ROW = "flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2";

export default async function DeckPage() {
  const [user, { t }, settings] = await Promise.all([requireUser(), getI18n(), getSettings()]);
  const open = await sectionsFor(user.role);
  const [deck, notes, papers, sheets] = await Promise.all([
    getDeck(user.id, open),
    open.has("notes") ? listNotes(user.id, { limit: 4 }) : [],
    open.has("documents") ? listPapers(user.id, { limit: 5 }) : [],
    open.has("sheets") ? listSheets(user.id, { limit: 4 }) : [],
  ]);
  const now = new Date();

  const firing = deck.alerts.filter((alert) => alert.status === "firing");
  const troubled = deck.services.filter((service) => service.status !== "operational").length;
  const watching = ["alerts", "incidents", "services"].some((key) => open.has(key as SectionKey));
  const troubles = [
    firing.length > 0 ? t("deck.state.alerts", { count: firing.length }) : null,
    deck.openIncidents.length > 0 ? t("deck.state.incidents", { count: deck.openIncidents.length }) : null,
    troubled > 0 ? t("deck.state.services", { count: troubled }) : null,
  ].filter(Boolean);
  const { totals } = deck;
  const drafts = deck.tracks.reduce((sum, row) => sum + row.drafts, 0);
  const can = (section: SectionKey, permission: string) => open.has(section) && hasPermission(user.role, permission);
  const canEdit = can("runbooks", "content:write");
  const empty = (text: string) => <p className="px-4 py-5 text-[14px] text-muted">{text}</p>;
  const more = (href: string) => (
    <Link href={href} className="btn btn-ghost btn-sm">
      {t("common.viewAll")}
    </Link>
  );

  /** One panel per open section, in order of how often it is needed. */
  const panels: Partial<Record<SectionKey, ReactNode>> = {
    tasks: (
      <Panel as="section">
            <PanelHeader title={t("deck.tasks")} action={more("/tasks")} />
            {deck.tasks.length === 0 ? empty(t("deck.noTasks")) : null}
            <ul className="divide-y divide-line">
              {deck.tasks.map((task) => (
                <li key={task.id}>
                  <Link href={`/tasks?open=${task.id}`} className={ROW}>
                    <span className="figure w-7 text-[13px]">{task.priority.toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{task.title}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {task.ref}, {task.assigneeName ?? t("tk.unassigned")}
                      </span>
                    </span>
                    {task.dueAt ? <Time value={task.dueAt} style="relative" className={cn("text-[13px]", task.dueAt < now ? "font-semibold text-danger" : "text-muted")} /> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
    ),
    notes: (
      <div key="notes" className="space-y-3">
        {can("notes", "note:write") ? <NoteComposer /> : null}
        {notes.length > 0 ? (
          <Panel as="section">
            <PanelHeader title={t("nav.notes")} action={more("/notes")} />
            <ul className="divide-y divide-line">
              {notes.map((note) => (
                <li key={note.id}>
                  <Link href={`/notes/${note.id}`} className={ROW}>
                    <SectionIcon section="notes" size={18} className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{note.title || t("note.untitled")}</span>
                    <Time value={note.updatedAt} style="relative" className="shrink-0 text-[13px] text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
    ),
    documents: (
      <Panel key="documents" as="section">
        <PanelHeader title={t("nav.documents")} action={more("/documents")} />
        {papers.length === 0 ? empty(t("doc.none")) : null}
        <ul className="divide-y divide-line">
          {papers.map((paper) => (
            <li key={paper.id}>
              <Link href={`/documents/${paper.id}`} className={ROW}>
                <SectionIcon section="documents" size={18} className="shrink-0 text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{paper.title}</span>
                  <span className="block truncate text-[13px] text-muted">{[t(`doc.kind.${paper.kind}`), paper.folder].filter(Boolean).join(", ")}</span>
                </span>
                <Time value={paper.updatedAt} style="relative" className="shrink-0 text-[13px] text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    ),
    sheets: (
      <Panel key="sheets" as="section">
        <PanelHeader title={t("nav.sheets")} action={more("/sheets")} />
        {sheets.length === 0 ? empty(t("sh.none")) : null}
        <ul className="divide-y divide-line">
          {sheets.map((sheet) => (
            <li key={sheet.id}>
              <Link href={`/sheets/${sheet.id}`} className={ROW}>
                <SectionIcon section="sheets" size={18} className="shrink-0 text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{sheet.title}</span>
                  <span className="block truncate text-[13px] text-muted">{t("sh.rows", { count: sheet.rowCount })}</span>
                </span>
                <Time value={sheet.updatedAt} style="relative" className="shrink-0 text-[13px] text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    ),
    runbooks: (
      <Panel as="section">
            <PanelHeader title={t("deck.popular")} action={more("/runbooks")} />
            {deck.runbooks.length === 0 ? (
              <EmptyState
                title={t("rb.none")}
                description={t("rb.noneHint")}
                action={
                  canEdit ? (
                    <Link href="/runbooks/new" className="btn btn-primary">
                      {t("rb.template")}
                    </Link>
                  ) : null
                }
              />
            ) : (
              <ul className="divide-y divide-line">
                {deck.runbooks.map((runbook) => (
                  <li key={runbook.id}>
                    <Link href={`/runbooks/${runbook.slug}`} className={ROW}>
                      {runbook.track ? <TrackIcon track={runbook.track} /> : <span className="lamp mx-1" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium">{runbook.title}</span>
                        <span className="block truncate text-[13px] text-muted">{[runbook.category, runbook.serviceName].filter(Boolean).join(", ")}</span>
                      </span>
                      <span className="shrink-0 text-right text-[13px] text-muted">
                        <span className="block">{t("rb.minutes", { count: runbook.estimatedMinutes })}</span>
                        <span className="block">{runbook.runCount > 0 ? t("rb.runs", { count: runbook.runCount }) : t("rb.neverRun")}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
    ),
    incidents: (
      <Panel as="section">
            <PanelHeader title={t("deck.openIncidents")} action={more("/incidents")} />
            {deck.openIncidents.length === 0 ? empty(t("deck.noIncidents")) : null}
            <ul className="divide-y divide-line">
              {deck.openIncidents.map((incident) => (
                <li key={incident.id}>
                  <Link href={`/incidents/${incident.id}`} className={ROW}>
                    <Chip className={SEVERITY[incident.severity].className}>{SEVERITY[incident.severity].label}</Chip>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{incident.title}</span>
                      <span className="block truncate text-[13px] text-muted">
                        <span className={INCIDENT_STATUS[incident.status].text}>{t(`status.${incident.status}`)}</span>
                        {incident.serviceName ? `, ${incident.serviceName}` : ""}
                        {incident.commanderName ? `, ${incident.commanderName}` : ""}
                      </span>
                    </span>
                    <Elapsed since={incident.detectedAt} className="figure text-[13.5px]" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
    ),
    changes: (
      <Panel as="section">
            <PanelHeader title={t("deck.changes")} action={more("/changes")} />
            {deck.changes.length === 0 ? empty(t("deck.noChanges")) : null}
            <ul className="divide-y divide-line">
              {deck.changes.map((change) => (
                <li key={change.id}>
                  <Link href={`/changes/${change.id}`} className={ROW}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{change.title}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {change.ref}, <Time value={change.plannedStart} />
                      </span>
                    </span>
                    <Chip className={CHANGE_STATUS[change.status]}>{t(`ch.status.${change.status}`)}</Chip>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
    ),
  };
  const shown = (Object.keys(panels) as SectionKey[]).filter((section) => open.has(section));

  return (
    <div className="space-y-5">
      <section className="deck-hero -mt-5! sm:-mt-7!">
        <AuroraScene variant="hero" effects={user.preferences.effects ?? settings.effects} />
        <div>
          <h1 className="text-[clamp(19px,1.8vw,23px)]">{t("nav.deck")}</h1>
          {watching ? (
            <p className={cn("mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]", troubles.length > 0 ? "text-ink" : "text-muted")}>
              <span className={cn("beacon -mr-1.5", troubles.length > 0 && "bg-fire")} data-live={firing.length > 0} />
              {(troubles.length > 0 ? troubles : [t("deck.calm")]).map((text) => (
                <span key={text}>{text}</span>
              ))}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {can("documents", "document:write") ? (
            <Link href="/documents/new" className="btn btn-ghost">
              <SectionIcon section="documents" size={16} /> {t("doc.new")}
            </Link>
          ) : null}
          {canEdit ? (
            <Link href="/runbooks/new" className="btn btn-ghost">
              <SectionIcon section="runbooks" size={16} /> {t("rb.new")}
            </Link>
          ) : null}
          {can("incidents", "incident:command") ? (
            <Link href="/incidents/new" className="btn btn-ghost sm:hidden">
              <CircleAlert size={16} className="text-danger" /> {t("inc.declare")}
            </Link>
          ) : null}
          {can("tasks", "task:manage") ? (
            <Link href="/tasks?new=1" className="btn btn-primary">
              <Plus size={16} /> {t("tk.new")}
            </Link>
          ) : null}
        </div>
      </section>

      {firing.length > 0 ? (
        <Panel as="section" className="border-fire/60">
          <PanelHeader title={t("deck.needsAck")} action={more("/alerts")} />
          <ul className="divide-y divide-line">
            {firing.slice(0, 6).map((alert) => (
              <li key={alert.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <Chip className={cn(ALERT_SEVERITY[alert.severity], "min-w-24 justify-center")}>{t(`al.sev.${alert.severity}`)}</Chip>
                <div className="min-w-0 flex-1 basis-64">
                  <Link href={`/alerts?focus=${alert.id}`} className="block text-[15px] font-medium hover:underline sm:truncate">
                    {alert.title}
                  </Link>
                  <p className="truncate text-[13px] text-muted">{[alert.serviceName, sourceName(alert.source, t)].filter(Boolean).join(", ")}</p>
                </div>
                <Elapsed since={alert.firingSince} className="figure text-[14.5px] sm:w-24 sm:text-right" />
                {hasPermission(user.role, "alert:manage") ? (
                  <span className="max-sm:ml-auto">
                    <AlertActions id={alert.id} status={alert.status} compact />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {deck.running.length > 0 ? (
        <Panel as="section">
          <PanelHeader title={t("deck.running")} />
          <ul className="divide-y divide-line">
            {deck.running.map((run) => {
              const done = run.steps.filter((step) => step.done).length;
              return (
                <li key={run.id}>
                  <Link href={`/runbooks/${run.slug}`} className={ROW}>
                    <span className="figure w-12 text-[14px]">
                      {done}/{run.steps.length}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{run.title}</span>
                      <span className="block text-[13px] text-muted">
                        {run.startedByName ? `${run.startedByName}, ` : ""}
                        <Time value={run.startedAt} style="relative" />
                      </span>
                      <span className="mt-2 block h-1 overflow-hidden rounded-full bg-surface-2">
                        <span className="block h-full bg-accent" style={{ width: `${run.steps.length ? (done / run.steps.length) * 100 : 0}%` }} />
                      </span>
                    </span>
                    <span className="link text-[14px] max-sm:hidden">{t("deck.resume")}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {[0, 1].map((side) => (
          <div key={side} className="space-y-4">
            {shown
              .filter((_, index) => index % 2 === side)
              .map((section) => (
                <Fragment key={section}>{panels[section]}</Fragment>
              ))}
          </div>
        ))}
      </div>

      {open.has("runbooks") ? (
        <>
          <section aria-label={t("deck.tracks")}>
            <ul className="panel grid divide-line max-md:divide-y md:grid-cols-3 md:divide-x">
              {deck.tracks.map(({ track, published, minutes }) => (
                <li key={track}>
                  <Link href={`/runbooks?track=${track}`} className="flex h-full gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2">
                    <TrackIcon track={track} size={18} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium">{t(`track.${track}`)}</span>
                      <span className="mt-0.5 block text-[13px] text-muted">{t(`track.${track}.hint`)}</span>
                      <span className="mt-2 block text-[13px]">
                        {published > 0 ? `${t("deck.trackCount", { count: published })}, ~${t("rb.minutes", { count: minutes })}` : t("deck.trackEmpty")}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <Readouts
            items={[
              { label: t("deck.published"), value: totals.published, hint: t("deck.publishedHint", { count: drafts }) },
              { label: t("deck.stale"), value: totals.stale, hint: t("deck.staleHint"), tone: totals.stale > 0 ? "warn" : "default" },
              { label: t("deck.runs"), value: totals.finished, hint: t("deck.runsHint", { share: totals.finished === 0 ? "–" : `${Math.round((totals.completed / totals.finished) * 100)}%` }) },
              { label: t("rp.mttr"), value: formatSeconds(totals.mttr), hint: t("rp.days", { count: 30 }) },
            ]}
          />
        </>
      ) : null}

      {open.has("services") ? (
        <section className="space-y-2.5">
          <h2 className="text-[17px]">{t("nav.services")}</h2>
          {deck.services.length + deck.alerts.length > 0 ? (
            <ServiceBoard tiles={serviceTiles(deck.services, deck.alerts)} t={t} />
          ) : (
            <Panel>
              <EmptyState
                title={t("deck.noServices")}
                description={t("deck.noServicesHint")}
                action={
                  canEdit ? (
                    <Link href="/services" className="btn btn-ghost">
                      {t("deck.addServices")}
                    </Link>
                  ) : null
                }
              />
            </Panel>
          )}
        </section>
      ) : null}
    </div>
  );
}
