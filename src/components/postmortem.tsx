"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { ErrorNote, Field, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Chip } from "@/components/ui";

const FIELDS = [
  { key: "summary", rows: 3, max: 20_000 },
  { key: "impact", rows: 3, max: 20_000 },
  { key: "rootCause", rows: 4, max: 4000 },
  { key: "contributingFactors", rows: 3, max: 20_000 },
  { key: "resolution", rows: 3, max: 4000 },
  { key: "wentWell", rows: 3, max: 20_000 },
  { key: "wentWrong", rows: 3, max: 20_000 },
] as const;
export type PostmortemText = Record<(typeof FIELDS)[number]["key"], string>;

/** The written account of an incident. It names causes and conditions, never people at fault. */
export function Postmortem({ incidentId, text, status, resolved, editable }: { incidentId: number; text: PostmortemText; status: "draft" | "published" | null; resolved: boolean; editable: boolean }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [edits, setEdits] = useState<Partial<PostmortemText>>({});
  // Seven empty fields only stand in the way while the incident is still going on.
  const [started, setStarted] = useState(resolved || FIELDS.some(({ key }) => text[key]));
  const form = { ...text, ...edits };
  const published = status === "published";
  const writing = editable && !published;
  const dirty = FIELDS.some(({ key }) => form[key] !== text[key]);
  const save = (next?: "draft" | "published") => void run(`/api/incidents/${incidentId}/postmortem`, { method: "PUT", body: { ...edits, ...(next ? { status: next } : {}) } }, { toast: t(next === "published" ? "pm.published" : "common.saved"), then: () => setEdits({}) });

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {published ? <Chip className="bg-safe/15 text-ok ring-safe/50">{t("pm.status.published")}</Chip> : <p className="text-[14px] text-muted">{t(resolved ? "pm.hint" : "pm.early")}</p>}
        {published && editable ? (
          <button type="button" disabled={pending} className="btn btn-ghost btn-sm" onClick={() => save("draft")}>
            {t("pm.reopen")}
          </button>
        ) : null}
      </div>
      {writing && !started ? (
        <button type="button" className="btn btn-ghost" onClick={() => setStarted(true)}>
          {t("pm.write")}
        </button>
      ) : writing ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          {FIELDS.map(({ key, rows, max }) => (
            <Field key={key} label={t(`pm.${key}`)} hint={t(`pm.${key}.hint`)}>
              <textarea rows={rows} maxLength={max} className="input" value={form[key]} onChange={(event) => setEdits({ ...edits, [key]: event.target.value })} />
            </Field>
          ))}
          <ErrorNote>{error}</ErrorNote>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending || !dirty} className="btn btn-primary">
              {pending ? <Loader2 size={15} className="animate-spin" /> : null}
              {t("common.save")}
            </button>
            <button type="button" disabled={pending || !resolved || !form.rootCause.trim()} title={resolved ? undefined : t("pm.early")} className="btn btn-ghost" onClick={() => save("published")}>
              {t("pm.publish")}
            </button>
          </div>
        </form>
      ) : (
        <>
          <dl className="space-y-4">
            {FIELDS.filter(({ key }) => text[key]).map(({ key }) => (
              <div key={key}>
                <dt className="label">{t(`pm.${key}`)}</dt>
                <dd className="mt-1 max-w-[80ch] whitespace-pre-wrap text-[14px]">{text[key]}</dd>
              </div>
            ))}
          </dl>
          {FIELDS.some(({ key }) => text[key]) ? null : <p className="text-[14px] text-muted">{t("pm.none")}</p>}
          <ErrorNote>{error}</ErrorNote>
        </>
      )}
    </div>
  );
}
