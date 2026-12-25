"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { CheckField, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useNewForm } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { RedirectingDelete } from "@/components/redirecting-delete";
import { changedFields } from "@/lib/client";
import { SLO_WINDOWS } from "@/lib/ops/options";
import { allowedDowntime } from "@/lib/ops/slo";
import { formatSeconds } from "@/lib/utils";

export type SloChoices = { services: { id: number; name: string }[]; monitors: { id: number; name: string; serviceId: number | null }[] };
type Stored = { id: number; name: string; description: string | null; serviceId: number; monitorId: number | null; latencyMs: number | null; target: number; windowDays: number; alerting: boolean };

function SloForm({ slo, services, monitors, onDone }: SloChoices & { slo: Stored | null; onDone: () => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState(() => ({ name: slo?.name ?? "", description: slo?.description ?? "", serviceId: slo?.serviceId ?? null, monitorId: slo?.monitorId ?? null, latencyMs: slo?.latencyMs ?? null, target: slo?.target ?? 99.9, windowDays: slo?.windowDays ?? 30, alerting: slo?.alerting ?? true }));
  const [opened] = useState(form);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const own = monitors.filter((monitor) => form.serviceId === null || monitor.serviceId === form.serviceId || monitor.id === form.monitorId);
  const recount = slo !== null && (form.monitorId !== opened.monitorId || form.latencyMs !== opened.latencyMs);
  return (
    <SheetForm pending={pending} error={error} submit={t("common.save")} onSubmit={() => void run(slo ? `/api/slos/${slo.id}` : "/api/slos", { method: slo ? "PATCH" : "POST", body: slo ? changedFields(form, opened) : form }, { toast: t("common.saved"), then: onDone })}>
      <Field label={t("common.service")}>
        <IdSelect required value={form.serviceId} onChange={(serviceId) => set({ serviceId })} options={services.map((row) => ({ value: row.id, label: row.name }))} />
      </Field>
      <Field label={t("common.name")} hint={t("slo.nameHint")}>
        <input required minLength={2} maxLength={100} className="input" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <Field label={t("common.description")}>
        <textarea rows={2} maxLength={500} className="input" value={form.description} onChange={(event) => set({ description: event.target.value })} />
      </Field>
      <Field label={t("slo.source")} hint={t("slo.sourceHint")}>
        <IdSelect value={form.monitorId} onChange={(monitorId) => set({ monitorId, ...(monitorId === null ? { latencyMs: null } : {}) })} options={own.map((row) => ({ value: row.id, label: row.name }))} empty={t("slo.sourceApi")} />
      </Field>
      {form.monitorId === null ? null : (
        <Field label={t("slo.latency")} hint={t("slo.latencyHint")}>
          <input type="number" min={1} max={60_000} className="input" value={form.latencyMs ?? ""} onChange={(event) => set({ latencyMs: event.target.value ? Number(event.target.value) : null })} />
        </Field>
      )}
      {recount ? <p className="notice">{t(opened.monitorId === null ? "slo.recountApi" : "slo.recount")}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("slo.target")}>
          <input type="number" required min={50} max={99.999} step="any" className="input" value={form.target} onChange={(event) => set({ target: Number(event.target.value) })} />
        </Field>
        <Field label={t("slo.window")}>
          <select className="input" value={form.windowDays} onChange={(event) => set({ windowDays: Number(event.target.value) })}>
            {SLO_WINDOWS.map((days) => (
              <option key={days} value={days}>
                {t("oc.days", { count: days })}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {form.target >= 50 && form.target < 100 ? <p className="text-[14px] text-muted">{t("slo.allows", { time: formatSeconds(allowedDowntime(form.target, form.windowDays)) })}</p> : null}
      <CheckField label={t("slo.alerting")} hint={t("slo.alertingHint")} checked={form.alerting} onChange={(alerting) => set({ alerting })} />
    </SheetForm>
  );
}

export function NewSlo(choices: SloChoices) {
  const { t } = useI18n();
  const form = useNewForm();
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={form.show}>
        <Plus size={16} /> {t("slo.new")}
      </button>
      <Sheet open={form.open} onClose={form.close} title={t("slo.new")}>
        <SloForm {...choices} slo={null} onDone={form.close} />
      </Sheet>
    </>
  );
}

export function EditSlo({ slo, ...choices }: SloChoices & { slo: Stored }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
        <Pencil size={15} /> {t("common.edit")}
      </button>
      <RedirectingDelete url={`/api/slos/${slo.id}`} to="/slos" />
      <Sheet open={open} onClose={() => setOpen(false)} title={slo.name}>
        <SloForm {...choices} slo={slo} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}
