"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Siren } from "lucide-react";
import { DateTimeInput, ErrorNote, Field, IdSelect, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { SEVERITY, SEVERITY_ORDER, cn, type SeverityKey } from "@/lib/utils";

type Named = { id: number; name: string };

/** Severity is chosen first and by consequence, because that is the one thing the caller already knows. */
export function SeverityPicker({ value, onChange }: { value: SeverityKey; onChange: (value: SeverityKey) => void }) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={t("common.severity")} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {SEVERITY_ORDER.map((key) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          className={cn("rounded-control border-2 px-3 py-2.5 text-left", value === key ? cn(SEVERITY[key].className, key === "sev4" ? "border-ink" : "border-transparent") : "border-line hover:border-line-strong")}
        >
          <span className="figure block text-[16px] leading-tight">{SEVERITY[key].label}</span>
          <span className="block text-[13px] leading-snug">{t(`sev.${key}.hint`)}</span>
        </button>
      ))}
    </div>
  );
}

export function IncidentForm({ services, runbooks, commanders, currentUserId, serviceId }: { services: Named[]; runbooks: { id: number; title: string }[]; commanders: Named[]; currentUserId: number; serviceId: number | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({
    title: "",
    severity: "sev2" as SeverityKey,
    serviceId,
    runbookId: null as number | null,
    commanderId: currentUserId as number | null,
    summary: "",
    impact: "",
    detectedAt: null as string | null,
  });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  return (
    <form
      className="panel space-y-5 p-5"
      onSubmit={(event) => {
        event.preventDefault();
        void run<{ incident: { id: number } }>(
          "/api/incidents",
          { method: "POST", body: { ...form, summary: form.summary || null, impact: form.impact || null, detectedAt: form.detectedAt ?? undefined } },
          { then: (data) => router.push(`/incidents/${data.incident.id}`) },
        );
      }}
    >
      <SeverityPicker value={form.severity} onChange={(severity) => set({ severity })} />
      <Field label={t("inc.whatHappening")}>
        <input required autoFocus minLength={6} maxLength={180} className="input text-[16px]" value={form.title} onChange={(event) => set({ title: event.target.value })} placeholder={t("inc.titleHint")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("inc.affectedService")}>
          <IdSelect value={form.serviceId} onChange={(value) => set({ serviceId: value })} options={services.map((s) => ({ value: s.id, label: s.name }))} empty={t("inc.unknownService")} />
        </Field>
        <Field label={t("inc.commander")}>
          <IdSelect value={form.commanderId} onChange={(value) => set({ commanderId: value })} options={commanders.map((c) => ({ value: c.id, label: c.name }))} />
        </Field>
        <Field label={t("inc.summary")}>
          <textarea rows={4} maxLength={2000} className="input" value={form.summary} onChange={(event) => set({ summary: event.target.value })} placeholder={t("inc.summaryHint")} />
        </Field>
        <Field label={t("inc.impact")}>
          <textarea rows={4} maxLength={600} className="input" value={form.impact} onChange={(event) => set({ impact: event.target.value })} placeholder={t("inc.impactHint")} />
        </Field>
        <Field label={t("inc.attachRunbook")}>
          <IdSelect value={form.runbookId} onChange={(value) => set({ runbookId: value })} options={runbooks.map((r) => ({ value: r.id, label: r.title }))} empty={t("inc.noneRunbook")} />
        </Field>
        <Field label={t("inc.detectedAt")} hint={t("inc.detectedAtHint")}>
          <DateTimeInput value={form.detectedAt} onChange={(value) => set({ detectedAt: value })} />
        </Field>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4">
        <button type="submit" disabled={pending} className="btn btn-danger">
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Siren size={16} />} {t("inc.declare")}
        </button>
        <p className="text-[13px] text-muted">{t("inc.declareNote")}</p>
      </div>
    </form>
  );
}
