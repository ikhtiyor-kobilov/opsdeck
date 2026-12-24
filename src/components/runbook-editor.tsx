"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2 } from "lucide-react";
import { ErrorNote, Field, IdSelect, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { MarkdownEditor } from "@/components/markdown-editor";
import { TrackIcon } from "@/components/track";
import type { Runbook } from "@/db/schema";
import { parseRunSteps } from "@/lib/markdown";
import { TRACKS, type Track } from "@/lib/ops/options";
import type { RunbookDraft } from "@/lib/ops/runbook-templates";

type Starter = { id: string; track: Track | null; title: string; summary: string; draft: RunbookDraft };

type Props = {
  runbook: Runbook | null;
  services: { id: number; name: string }[];
  categories: string[];
  canPublish: boolean;
  /** Text a new runbook starts with, when somebody came here from a template. */
  initial?: RunbookDraft | null;
  track?: Track | null;
  templates?: Starter[];
};

export function RunbookEditor({ runbook, services, categories, canPublish, initial, track, templates = [] }: Props) {
  const { t } = useI18n();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({
    title: runbook?.title ?? initial?.title ?? "",
    summary: runbook?.summary ?? initial?.summary ?? "",
    body: runbook?.body ?? initial?.body ?? "",
    category: runbook?.category ?? initial?.category ?? "",
    track: runbook ? runbook.track : (initial?.track ?? track ?? null),
    tags: (runbook?.tags ?? initial?.tags ?? []).join(", "),
    status: runbook?.status ?? "draft",
    serviceId: runbook?.serviceId ?? null,
    estimatedMinutes: runbook?.estimatedMinutes ?? initial?.estimatedMinutes ?? 10,
    revisionNote: "",
  });
  const [dirty, setDirty] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const steps = useMemo(() => parseRunSteps(form.body).length, [form.body]);

  const set = (patch: Partial<typeof form>) => {
    setForm((current) => ({ ...current, ...patch }));
    setDirty(true);
  };

  /** Fills in the text and everything the person has not written yet. */
  const start = ({ draft }: Starter) =>
    set({
      body: draft.body,
      title: form.title || draft.title,
      summary: form.summary || draft.summary,
      category: form.category || draft.category,
      tags: form.tags || draft.tags.join(", "),
      track: draft.track ?? form.track,
      estimatedMinutes: draft.estimatedMinutes,
    });

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = () =>
    void run<{ runbook: { slug: string } }>(
      runbook ? `/api/runbooks/${runbook.id}` : "/api/runbooks",
      {
        method: runbook ? "PATCH" : "POST",
        body: {
          ...form,
          ...(runbook ? { baseVersion: runbook.version } : {}),
          revisionNote: form.revisionNote.trim() || undefined,
          tags: [...new Set(form.tags.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 10),
        },
      },
      {
        toast: t("common.saved"),
        then: (data) => {
          setDirty(false);
          router.push(`/runbooks/${data.runbook.slug}`);
        },
      },
    );

  return (
    <form
      ref={formRef}
      className="grid items-start gap-4 lg:grid-cols-[1fr_320px]"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          formRef.current?.requestSubmit();
        }
      }}
    >
      <div className="space-y-4">
        <div className="panel space-y-4 p-4">
          <Field label={t("rb.field.title")}>
            <input required minLength={4} maxLength={160} autoFocus={!runbook} className="input text-[16px]" value={form.title} onChange={(event) => set({ title: event.target.value })} />
          </Field>
          <Field label={t("rb.field.summary")} hint={t("rb.summaryHint")}>
            <input maxLength={400} className="input" value={form.summary} onChange={(event) => set({ summary: event.target.value })} />
          </Field>
        </div>

        {templates.length > 0 && !form.body.trim() ? (
          <section className="panel space-y-3 p-4">
            <div>
              <h2 className="text-[16px]">{t("rb.template")}</h2>
              <p className="mt-0.5 text-[13.5px] text-muted">{t("rb.templateHint")}</p>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {templates
                .filter((template) => !form.track || !template.track || template.track === form.track)
                .map((template) => (
                  <li key={template.id}>
                    <button type="button" onClick={() => start(template)} className="template-card">
                      <span className="flex items-start gap-2.5 text-[14.5px] font-medium leading-snug">
                        {template.track ? <TrackIcon track={template.track} size={17} className="mt-0.5" /> : <FileText size={17} className="mt-0.5 shrink-0 text-muted" />}
                        {template.title}
                      </span>
                      {template.summary ? <span className="mt-1 block pl-[27px] text-[13px] text-muted">{template.summary}</span> : null}
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ) : null}

        <div className="panel overflow-hidden">
          <MarkdownEditor value={form.body} onChange={(body) => set({ body })} label={t("rb.body")} minHeight={520} required mono className="border-0" />
          <p className="border-t border-line px-4 py-2 text-[13px] text-muted">{t("rb.stepCount", { count: steps })}</p>
        </div>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20">
        <div className="panel space-y-4 p-4">
          <Field label={t("common.status")} hint={canPublish ? t(`rb.status.${form.status}.hint`) : t("rb.cannotPublish")}>
            <select className="input" value={form.status} onChange={(event) => set({ status: event.target.value as Runbook["status"] })}>
              {(["draft", "published", "deprecated"] as const).map((value) => (
                <option key={value} value={value} disabled={!canPublish && value === "published"}>
                  {t(`rb.status.${value}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("rb.field.track")} hint={t(form.track ? `track.${form.track}.hint` : "rb.trackHint")}>
            <select className="input" value={form.track ?? ""} onChange={(event) => set({ track: TRACKS.find((value) => value === event.target.value) ?? null })}>
              <option value="">{t("rb.trackAny")}</option>
              {TRACKS.map((value) => (
                <option key={value} value={value}>
                  {t(`track.${value}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("common.service")} hint={t("rb.serviceHint")}>
            <IdSelect value={form.serviceId} onChange={(serviceId) => set({ serviceId })} options={services.map((service) => ({ value: service.id, label: service.name }))} />
          </Field>
          <Field label={t("rb.field.category")}>
            <input required minLength={2} maxLength={48} list="runbook-categories" className="input" value={form.category} onChange={(event) => set({ category: event.target.value })} />
          </Field>
          <datalist id="runbook-categories">
            {categories.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
          <Field label={t("rb.field.estimate")}>
            <input type="number" required min={1} max={600} className="input" value={form.estimatedMinutes} onChange={(event) => set({ estimatedMinutes: Number(event.target.value) })} />
          </Field>
          <Field label={t("rb.field.tags")} hint={t("rb.tagsHint")}>
            <input className="input" value={form.tags} onChange={(event) => set({ tags: event.target.value })} />
          </Field>
          {runbook ? (
            <Field label={t("rb.field.note")}>
              <input maxLength={200} className="input" value={form.revisionNote} onChange={(event) => set({ revisionNote: event.target.value })} />
            </Field>
          ) : null}
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" disabled={pending} className="btn btn-primary w-full">
            {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("common.save")}
          </button>
        </div>
        <details className="panel px-4 py-3">
          <summary className="label cursor-pointer">{t("rb.cheatsheet")}</summary>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
            {[
              ["## …", "rb.md.heading"],
              ["- [ ] …", "rb.md.step"],
              ["- …", "rb.md.list"],
              ["> …", "rb.md.warning"],
              ["> [!CAUTION] …", "rb.md.callout"],
              ["`…`", "rb.md.code"],
              ["```bash", "rb.md.block"],
              ["| … | … |", "rb.md.table"],
            ].map(([sample, key]) => (
              <div key={key} className="contents">
                <dt className="font-mono">{sample}</dt>
                <dd className="text-muted">{t(key!)}</dd>
              </div>
            ))}
          </dl>
        </details>
      </aside>
    </form>
  );
}
