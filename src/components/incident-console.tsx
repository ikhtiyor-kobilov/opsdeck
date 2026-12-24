"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Image as ImageIcon, Loader2, Paperclip, Pencil, X } from "lucide-react";
import { ActionButton, DateTimeInput, ErrorNote, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { SeverityPicker } from "@/components/incident-form";
import { changedFields } from "@/lib/client";
import { buildIncidentTimeline, type TimelineEvent } from "@/lib/incident-timeline";
import { INCIDENT_STATUS, INCIDENT_STATUS_ORDER, cn, durationBetween, formatBytes, type IncidentStatusKey, type SeverityKey } from "@/lib/utils";
import { localizeError } from "@/lib/error-messages";

type IncidentCard = { id: number; ref: string; title: string };

/** The five stages of a response as one switch; the current stage is lit. */
export function StatusStepper({ incidentId, current }: { incidentId: number; current: IncidentStatusKey }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const reached = INCIDENT_STATUS_ORDER.indexOf(current);
  return (
    <div>
      <div className="flex flex-wrap gap-1">
        {INCIDENT_STATUS_ORDER.map((status, index) => (
          <button
            key={status}
            type="button"
            disabled={pending || status === current}
            aria-current={status === current ? "step" : undefined}
            onClick={() => void run(`/api/incidents/${incidentId}`, { method: "PATCH", body: { status } }, { toast: t("inc.statusSaved") })}
            className={cn(
              "min-h-10 min-w-[104px] flex-1 rounded-control px-2 py-1.5 text-[14px] leading-tight font-medium transition-colors",
              status === current ? cn(INCIDENT_STATUS[status].className, "ring-1 ring-inset") : index < reached ? "bg-surface-2 text-ink" : "bg-surface-2 text-muted",
              status !== current && "hover:bg-line hover:text-ink",
            )}
          >
            {t(`status.${status}`)}
          </button>
        ))}
      </div>
      <ErrorNote className="mt-2">{error}</ErrorNote>
    </div>
  );
}

export function UpdateComposer({ incidentId, currentStatus }: { incidentId: number; currentStatus: IncidentStatusKey }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<IncidentStatusKey | null>(null);
  const submit = () => run(`/api/incidents/${incidentId}/updates`, { method: "POST", body: { body, status: status ?? currentStatus } }, { then: () => { setBody(""); setStatus(null); } });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="space-y-3 border-b border-line p-4"
    >
      <textarea
        required
        minLength={3}
        maxLength={4000}
        rows={3}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && body.trim().length >= 3) {
            event.preventDefault();
            void submit();
          }
        }}
        placeholder={t("inc.updatePlaceholder")}
        aria-label={t("inc.postUpdate")}
        className="input"
      />
      <div className="flex flex-wrap items-center gap-2">
        <select value={status ?? currentStatus} onChange={(event) => setStatus(event.target.value as IncidentStatusKey)} className="input w-auto" aria-label={t("common.status")}>
          {INCIDENT_STATUS_ORDER.map((value) => (
            <option key={value} value={value}>
              {t(`status.${value}`)}
            </option>
          ))}
        </select>
        <button type="submit" disabled={pending || body.trim().length < 3} className="btn btn-primary ml-auto">
          {pending ? <Loader2 size={15} className="animate-spin" /> : null}
          {t("inc.postUpdate")}
        </button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}

export function PostmortemEditor({ incidentId, editable, ...initial }: { incidentId: number; editable: boolean; rootCause: string; resolution: string; impact: string }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [edits, setEdits] = useState<Partial<typeof initial>>({});
  const form = { ...initial, ...edits };
  const fields = [
    { key: "impact", label: t("inc.impact"), hint: t("inc.impactHint"), max: 600 },
    { key: "rootCause", label: t("inc.rootCause"), hint: t("inc.rootCauseHint"), max: 4000 },
    { key: "resolution", label: t("inc.resolution"), hint: t("inc.resolutionHint"), max: 4000 },
  ] as const;
  if (!editable) {
    return (
      <dl className="space-y-4 p-4">
        {fields.map((field) => (
          <div key={field.key}>
            <dt className="label">{field.label}</dt>
            <dd className="mt-1 whitespace-pre-wrap text-[14px]">{initial[field.key] || "–"}</dd>
          </div>
        ))}
      </dl>
    );
  }
  const dirty = fields.some((field) => form[field.key] !== initial[field.key]);
  return (
    <form
      className="space-y-4 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run(`/api/incidents/${incidentId}`, { method: "PATCH", body: edits }, { toast: t("common.saved"), then: () => setEdits({}) });
      }}
    >
      {fields.map((field) => (
        <Field key={field.key} label={field.label}>
          <textarea rows={3} maxLength={field.max} className="input" placeholder={field.hint} value={form[field.key]} onChange={(event) => setEdits({ ...edits, [field.key]: event.target.value })} />
        </Field>
      ))}
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={pending || !dirty} className="btn btn-primary">
        {pending ? <Loader2 size={15} className="animate-spin" /> : null}
        {t("inc.savePostmortem")}
      </button>
    </form>
  );
}

export function RelatedIncidents({ incidentId, editable, duplicateOf, duplicates, links, options }: { incidentId: number; editable: boolean; duplicateOf: IncidentCard | null; duplicates: IncidentCard[]; links: { linkId: number; other: IncidentCard }[]; options: IncidentCard[] }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [target, setTarget] = useState<number | null>(null);
  const url = `/api/incidents/${incidentId}`;
  const list = [
    ...(duplicateOf ? [{ key: "dup", card: duplicateOf, note: t("inc.duplicateOf"), remove: { url, method: "PATCH", body: { duplicateOfId: null } } }] : []),
    ...duplicates.map((card) => ({ key: `d${card.id}`, card, note: t("inc.itsDuplicate"), remove: null })),
    ...links.map(({ linkId, other }) => ({ key: `l${linkId}`, card: other, note: t("inc.linked"), remove: { url: `${url}/links/${linkId}`, method: "DELETE", body: undefined } })),
  ];
  const send = (kind: "link" | "duplicate") =>
    run(kind === "link" ? `${url}/links` : url, kind === "link" ? { method: "POST", body: { linkedIncidentId: target } } : { method: "PATCH", body: { duplicateOfId: target } }, { then: () => setTarget(null) });

  return (
    <div>
      {list.length === 0 ? <p className="px-4 py-3 text-[14px] text-muted">{t("inc.noLinks")}</p> : null}
      <ul className="divide-y divide-line">
        {list.map(({ key, card, note, remove }) => (
          <li key={key} className="flex items-center gap-3 px-4 py-2.5">
            <Link href={`/incidents/${card.id}`} className="min-w-0 flex-1 hover:underline">
              <span className="figure mr-2 text-[13px]">{card.ref}</span>
              <span className="text-[14px]">{card.title}</span>
              <span className="block text-[13px] text-muted">{note}</span>
            </Link>
            {editable && remove ? (
              <ActionButton url={remove.url} method={remove.method} body={remove.body} title={t("common.remove")} className="btn btn-ghost btn-sm px-2">
                <X size={14} />
              </ActionButton>
            ) : null}
          </li>
        ))}
      </ul>
      {editable && options.length > 0 ? (
        <div className="space-y-2 border-t border-line p-4">
          <IdSelect label={t("inc.pickIncident")} value={target} onChange={setTarget} options={options.map((o) => ({ value: o.id, label: `${o.ref}, ${o.title}` }))} empty={t("inc.pickIncident")} />
          <div className="flex gap-2">
            <button type="button" disabled={!target || pending} onClick={() => void send("link")} className="btn btn-ghost btn-sm">
              {t("inc.link")}
            </button>
            {!duplicateOf ? (
              <button type="button" disabled={!target || pending} onClick={() => void send("duplicate")} className="btn btn-ghost btn-sm">
                {t("inc.markDuplicate")}
              </button>
            ) : null}
          </div>
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}
    </div>
  );
}

export function IncidentAttachments({ incidentId, editable, attachments }: { incidentId: number; editable: boolean; attachments: { id: number; filename: string; mimeType: string; size: number; authorName: string | null }[] }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Multipart, so it cannot go through the JSON helper.
  const upload = async (event: FormEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    const body = new FormData();
    body.append("file", file);
    try {
      const response = await fetch(`/api/incidents/${incidentId}/attachments`, { method: "POST", body });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setError(localizeError(payload.error ?? `Request failed with status ${response.status}`, locale));
      } else router.refresh();
    } catch {
      setError(localizeError("The server cannot be reached. Check the network and try again.", locale));
    }
    setUploading(false);
    input.value = "";
  };

  return (
    <div>
      {attachments.length === 0 ? <p className="px-4 py-3 text-[14px] text-muted">{t("inc.noAttachments")}</p> : null}
      <ul className="divide-y divide-line">
        {attachments.map((file) => (
          <li key={file.id} className="flex items-center gap-3 px-4 py-2.5">
            {file.mimeType.startsWith("image/") ? <ImageIcon size={16} className="shrink-0 text-muted" /> : <FileText size={16} className="shrink-0 text-muted" />}
            <a href={`/api/incidents/${incidentId}/attachments/${file.id}`} target="_blank" rel="noreferrer" className="link min-w-0 flex-1 truncate text-[14px]">
              {file.filename}
            </a>
            <span className="figure text-[12.5px] text-muted">{formatBytes(file.size)}</span>
            {editable ? (
              <ActionButton url={`/api/incidents/${incidentId}/attachments/${file.id}`} method="DELETE" confirm={t("common.deleteAsk")} title={t("common.delete")} className="btn btn-ghost btn-sm px-2">
                <X size={14} />
              </ActionButton>
            ) : null}
          </li>
        ))}
      </ul>
      {editable ? (
        <div className="space-y-2 border-t border-line p-4">
          <label className={cn("btn btn-ghost btn-sm focus-within:outline-2 focus-within:outline-accent", uploading && "opacity-55")}>
            {uploading ? <Loader2 size={15} className="animate-spin" /> : <Paperclip size={15} />} {t("inc.attach")}
            <input type="file" className="sr-only" disabled={uploading} onChange={upload} />
          </label>
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}
    </div>
  );
}

type Core = { title: string; severity: SeverityKey; serviceId: number | null; commanderId: number | null; runbookId: number | null; detectedAt: string };

export function IncidentEdit({ incidentId, core, summary, services, runbooks, commanders }: { incidentId: number; core: Core; summary: string; services: { id: number; name: string }[]; runbooks: { id: number; title: string }[]; commanders: { id: number; name: string }[] }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState({ ...core, summary });
  const [form, setForm] = useState(opened);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          setOpened({ ...core, summary });
          setForm({ ...core, summary });
          setOpen(true);
        }}
      >
        <Pencil size={15} /> {t("common.edit")}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("inc.editDetails")}>
        <SheetForm pending={pending} error={error} submit={t("common.save")} onSubmit={() => void run(`/api/incidents/${incidentId}`, { method: "PATCH", body: changedFields({ ...form, summary: form.summary || null }, { ...opened, summary: opened.summary || null }) }, { toast: t("common.saved"), then: () => setOpen(false) })}>
          <Field label={t("inc.whatHappening")}>
            <input required minLength={4} maxLength={180} className="input" value={form.title} onChange={(event) => set({ title: event.target.value })} />
          </Field>
          <SeverityPicker value={form.severity} onChange={(severity) => set({ severity })} />
          <Field label={t("inc.summary")}>
            <textarea rows={4} maxLength={2000} className="input" value={form.summary} onChange={(event) => set({ summary: event.target.value })} />
          </Field>
          <Field label={t("inc.affectedService")}>
            <IdSelect value={form.serviceId} onChange={(serviceId) => set({ serviceId })} options={services.map((s) => ({ value: s.id, label: s.name }))} empty={t("inc.unknownService")} />
          </Field>
          <Field label={t("inc.commander")}>
            <IdSelect value={form.commanderId} onChange={(commanderId) => set({ commanderId })} options={commanders.map((c) => ({ value: c.id, label: c.name }))} />
          </Field>
          <Field label={t("inc.attachRunbook")}>
            <IdSelect value={form.runbookId} onChange={(runbookId) => set({ runbookId })} options={runbooks.map((r) => ({ value: r.id, label: r.title }))} empty={t("inc.noneRunbook")} />
          </Field>
          <Field label={t("inc.detectedAt")}>
            <DateTimeInput required value={form.detectedAt} onChange={(value) => value && set({ detectedAt: value })} />
          </Field>
        </SheetForm>
      </Sheet>
    </>
  );
}

/** How long the response spent in each stage, to scale. */
export function IncidentStages({ detectedAt, resolvedAt, updates }: { detectedAt: string | Date; resolvedAt: string | Date | null; updates: TimelineEvent[] }) {
  const { t } = useI18n();
  // Two updates with the same status are one stage.
  const stages = buildIncidentTimeline(detectedAt, resolvedAt, updates).reduce<{ status: IncidentStatusKey; start: Date; end: Date }[]>((list, segment) => {
    const last = list.at(-1);
    if (last?.status === segment.status) last.end = segment.end;
    else if (segment.status !== "resolved") list.push({ ...segment });
    return list;
  }, []);
  return (
    <div className="flex gap-1" suppressHydrationWarning>
      {stages.map((stage, index) => (
        <div key={index} className="min-w-[74px]" style={{ flexGrow: Math.max(stage.end.getTime() - stage.start.getTime(), 1), flexBasis: 0 }}>
          <div className={cn("h-2.5 rounded-[2px]", INCIDENT_STATUS[stage.status].dot)} />
          <p className="mt-1 truncate text-[13px] text-muted">{t(`status.${stage.status}`)}</p>
          <p className="figure text-[13px]" suppressHydrationWarning>
            {durationBetween(stage.start, stage.end)}
          </p>
        </div>
      ))}
    </div>
  );
}
