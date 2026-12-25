"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Plus } from "lucide-react";
import { AlertActions } from "@/components/alert-actions";
import { ErrorNote, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { SectionLink } from "@/components/section-link";
import { Elapsed, Time } from "@/components/time";
import { Chip, EmptyState, Panel } from "@/components/ui";
import { alertText, sourceName } from "@/lib/ops/service-board";
import { SEVERITIES } from "@/lib/ops/options";
import type { AlertRow } from "@/lib/ops/queries";
import { ALERT_SEVERITY, ALERT_STATUS, cn } from "@/lib/utils";

type RunbookLink = { id: number; slug: string; title: string; serviceId: number | null };

function Details({ alert, runbooks, canManage, canIncident }: { alert: AlertRow; runbooks: RunbookLink[]; canManage: boolean; canIncident: boolean }) {
  const { t, locale } = useI18n();
  const labels = Object.entries(alert.labels);
  const facts: [string, React.ReactNode][] = [
    [t("al.started"), <Time key="s" value={alert.startsAt} />],
    [t("al.lastReceived"), <Time key="r" value={alert.lastReceivedAt} />],
    [t("al.occurrences"), alert.occurrences],
    [t("al.escalated"), t("al.escalationLevel", { level: alert.escalationLevel })],
  ];
  if (alert.acknowledgedAt) facts.push([t("al.ackedBy"), <span key="a">{alert.acknowledgedByName}, <Time value={alert.acknowledgedAt} /></span>]);
  if (alert.resolvedAt) facts.push([t("al.resolvedAt"), <Time key="e" value={alert.resolvedAt} />]);

  return (
    <div className="space-y-4 border-t border-line bg-surface-2/60 px-4 py-4">
      {alert.description ? <p className="max-w-[80ch] whitespace-pre-line text-[14px]">{alertText(alert.description, alert.source, locale, t)}</p> : null}
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1 text-[14px]">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="label">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          {alert.incidentId ? (
            <div className="contents">
              <dt className="label">{t("common.incident")}</dt>
              <dd>
                <SectionLink href={`/incidents/${alert.incidentId}`} className="link">
                  {alert.incidentRef}
                </SectionLink>
              </dd>
            </div>
          ) : null}
          {alert.changeId ? (
            <div className="contents">
              <dt className="label">{t("common.change")}</dt>
              <dd>
                <SectionLink href={`/changes/${alert.changeId}`} className="link">
                  {alert.changeRef}
                </SectionLink>
              </dd>
            </div>
          ) : null}
        </dl>
        {labels.length > 0 ? (
          <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1 text-[13px]">
            {labels.slice(0, 16).map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="font-mono text-muted">{key}</dt>
                <dd className="break-all font-mono">{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      {runbooks.length > 0 ? (
        <div>
          <p className="label">{t("al.runbooks")}</p>
          <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
            {runbooks.map((runbook) => (
              <li key={runbook.id}>
                <SectionLink href={`/runbooks/${runbook.slug}`} className="link text-[14px]">
                  {runbook.title}
                </SectionLink>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {canManage && alert.status !== "resolved" ? <AlertActions id={alert.id} status={alert.status} incidentId={alert.incidentId} canIncident={canIncident} /> : null}
    </div>
  );
}

export function AlertList({ alerts, runbooks, focus, canManage, canIncident, hasSources, canConfigure, filtered }: { alerts: AlertRow[]; runbooks: RunbookLink[]; focus: number | null; canManage: boolean; canIncident: boolean; hasSources: boolean; canConfigure: boolean; filtered: boolean }) {
  const { t, locale } = useI18n();
  const say = (text: string, alert: AlertRow) => alertText(text, alert.source, locale, t);
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState<number | null>(focus);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const focusRow = useRef<HTMLLIElement>(null);
  useEffect(() => focusRow.current?.scrollIntoView({ block: "center" }), []);

  const live = alerts.filter((alert) => alert.status !== "resolved");
  const selected = live.filter((alert) => picked.has(alert.id));
  const bulk = (action: "ack" | "resolve") => run("/api/alerts/bulk", { method: "POST", body: { action, ids: selected.map((alert) => alert.id) } }, { toast: t(action === "ack" ? "al.ackDone" : "al.resolveDone"), then: () => setPicked(new Set()) });

  if (alerts.length === 0) {
    return (
      <Panel>
        <EmptyState
          title={filtered ? t("common.noResults") : t("al.allClear")}
          description={filtered ? t("common.noResultsHint") : hasSources ? t("al.noneHint") : t("al.noSourcesHint")}
          action={
            !hasSources && canConfigure && !filtered ? (
              <Link href="/admin/integrations?tab=sources" className="btn btn-primary">
                {t("al.connect")}
              </Link>
            ) : null
          }
        />
      </Panel>
    );
  }

  return (
    <div className="space-y-3">
      {canManage && live.length > 0 ? (
        <div className="flex min-h-9 flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2.5 pl-4 text-[14px]">
            <input type="checkbox" className="size-[18px]" checked={selected.length === live.length} onChange={(event) => setPicked(event.target.checked ? new Set(live.map((alert) => alert.id)) : new Set())} />
            {selected.length > 0 ? t("al.selected", { count: selected.length }) : t("al.selectAll")}
          </label>
          {selected.length > 0 ? (
            <>
              <button type="button" disabled={pending || !selected.some((alert) => alert.status === "firing")} onClick={() => void bulk("ack")} className="btn btn-primary btn-sm">
                {t("al.ack")}
              </button>
              <button type="button" disabled={pending} onClick={() => void bulk("resolve")} className="btn btn-ghost btn-sm">
                {t("al.resolve")}
              </button>
            </>
          ) : null}
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}
      <Panel className="overflow-hidden">
        <ul className="divide-y divide-line">
          {alerts.map((alert) => (
            <li key={alert.id} ref={alert.id === focus ? focusRow : undefined}>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-2.5">
                {canManage ? (
                  <input
                    type="checkbox"
                    aria-label={say(alert.title, alert)}
                    className="size-[18px]"
                    disabled={alert.status === "resolved"}
                    checked={picked.has(alert.id)}
                    onChange={() => {
                      const next = new Set(picked);
                      if (!next.delete(alert.id)) next.add(alert.id);
                      setPicked(next);
                    }}
                  />
                ) : null}
                <Chip className={cn(ALERT_SEVERITY[alert.severity], "min-w-24 justify-center")}>{t(`al.sev.${alert.severity}`)}</Chip>
                <button type="button" onClick={() => setOpen(open === alert.id ? null : alert.id)} aria-expanded={open === alert.id} className="flex min-w-0 flex-1 basis-60 items-center gap-2 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium sm:truncate">{say(alert.title, alert)}</span>
                    <span className="block truncate text-[13px] text-muted">{[alert.serviceName, sourceName(alert.source, t)].filter(Boolean).join(", ")}</span>
                  </span>
                  <ChevronDown size={17} className={cn("shrink-0 text-muted transition-transform", open === alert.id && "rotate-180")} />
                </button>
                <Chip className={cn(ALERT_STATUS[alert.status], "justify-center sm:min-w-28")}>{t(`al.status.${alert.status}`)}</Chip>
                <Elapsed since={alert.firingSince} until={alert.resolvedAt} className="figure text-[14px] sm:w-[74px] sm:text-right" />
                {canManage ? <span className="flex justify-end max-sm:ml-auto sm:w-24">{alert.status === "firing" ? <AlertActions id={alert.id} status="firing" compact /> : null}</span> : null}
              </div>
              {open === alert.id ? <Details alert={alert} runbooks={runbooks.filter((runbook) => runbook.serviceId === alert.serviceId)} canManage={canManage} canIncident={canIncident} /> : null}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

/** For what monitoring does not see: a user report, a failed job, an odd log line. */
export function RaiseAlert({ services }: { services: { id: number; name: string }[] }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState(false);
  const empty = { title: "", description: "", severity: "critical" as string, serviceId: null as number | null };
  const [form, setForm] = useState(empty);
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        <Plus size={16} /> {t("al.raise")}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("al.raise")}>
        <SheetForm pending={pending} error={error} submit={t("al.raise")} onSubmit={() => void run("/api/alerts", { method: "POST", body: form }, { toast: t("al.raised"), then: () => { setForm(empty); setOpen(false); } })}>
          <p className="text-[14px] text-muted">{t("al.raiseHint")}</p>
          <Field label={t("inc.whatHappening")}>
            <input autoFocus required minLength={4} maxLength={200} className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </Field>
          <Field label={t("common.severity")}>
            <select className="input" value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value })}>
              {SEVERITIES.map((value) => (
                <option key={value} value={value}>
                  {t(`al.sev.${value}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("common.service")}>
            <IdSelect value={form.serviceId} onChange={(serviceId) => setForm({ ...form, serviceId })} options={services.map((s) => ({ value: s.id, label: s.name }))} />
          </Field>
          <Field label={t("common.description")}>
            <textarea rows={5} maxLength={2000} className="input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </Field>
        </SheetForm>
      </Sheet>
    </>
  );
}
