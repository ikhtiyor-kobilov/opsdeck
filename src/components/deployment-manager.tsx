"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionButton, CheckField, DateTimeInput, Field, Sheet, SheetForm, useAction } from "@/components/form";
import { useNewForm } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { DEPLOYMENT_STATUSES, ENVIRONMENTS, type DeploymentStatus, type Environment } from "@/lib/ops/options";
import { DEPLOYMENT_LOOK, cn } from "@/lib/utils";

export type ServiceChoice = { slug: string; name: string };

export function NewDeployment({ services }: { services: ServiceChoice[] }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const sheet = useNewForm();
  const [form, setForm] = useState({ service: "", environment: "production" as Environment, version: "", status: "succeeded" as DeploymentStatus, startedAt: null as string | null, committedAt: null as string | null, change: "", note: "", unplanned: false });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={sheet.show}>
        <Plus size={16} /> {t("dep.new")}
      </button>
      <Sheet open={sheet.open} onClose={sheet.close} title={t("dep.new")}>
        <SheetForm pending={pending} error={error} submit={t("common.save")} onSubmit={() => void run("/api/deployments", { method: "POST", body: { ...form, change: form.change || null } }, { toast: t("common.saved"), then: sheet.close })}>
          <p className="text-[14px] text-muted">{t("dep.newHint")}</p>
          <Field label={t("common.service")}>
            <select required className="input" value={form.service} onChange={(event) => set({ service: event.target.value })}>
              <option value="">–</option>
              {services.map((service) => (
                <option key={service.slug} value={service.slug}>
                  {service.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("dep.version")}>
              <input required maxLength={120} className="input figure" placeholder="v2.4.1" value={form.version} onChange={(event) => set({ version: event.target.value })} />
            </Field>
            <Field label={t("dep.environment")}>
              <select className="input" value={form.environment} onChange={(event) => set({ environment: event.target.value as Environment })}>
                {ENVIRONMENTS.map((value) => (
                  <option key={value} value={value}>
                    {t(`env.${value}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("common.status")}>
              <select className="input" value={form.status} onChange={(event) => set({ status: event.target.value as DeploymentStatus })}>
                {DEPLOYMENT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {t(`dep.status.${value}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("dep.change")}>
              <input maxLength={40} className="input figure" placeholder="CHG-1042" value={form.change} onChange={(event) => set({ change: event.target.value })} />
            </Field>
            <Field label={t("dep.startedAt")} hint={t("inc.detectedAtHint")}>
              <DateTimeInput value={form.startedAt} onChange={(startedAt) => set({ startedAt })} />
            </Field>
            <Field label={t("dep.committedAt")} hint={t("dep.committedAtHint")}>
              <DateTimeInput value={form.committedAt} onChange={(committedAt) => set({ committedAt })} />
            </Field>
          </div>
          <Field label={t("ch.note")}>
            <textarea rows={2} maxLength={1000} className="input" value={form.note} onChange={(event) => set({ note: event.target.value })} />
          </Field>
          <CheckField label={t("dep.unplanned")} hint={t("dep.unplannedHint")} checked={form.unplanned} onChange={(unplanned) => set({ unplanned })} />
        </SheetForm>
      </Sheet>
    </>
  );
}

/** What can still be said about a deployment once it is over. */
export function DeploymentStatusSelect({ id, status, label }: { id: number; status: DeploymentStatus; label: string }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  return (
    <span className="block">
      <select aria-label={label} className={cn("chip chip-select ring-1", DEPLOYMENT_LOOK[status])} disabled={pending} value={status} onChange={(event) => void run(`/api/deployments/${id}`, { method: "PATCH", body: { status: event.target.value } }, { toast: t("common.saved") })}>
        {DEPLOYMENT_STATUSES.map((value) => (
          <option key={value} value={value}>
            {t(`dep.status.${value}`)}
          </option>
        ))}
      </select>
      {error ? <span role="alert" className="block text-[13px] text-danger">{error}</span> : null}
    </span>
  );
}

export function MarkCause({ id, incidentId, marked }: { id: number; incidentId: number; marked: boolean }) {
  const { t } = useI18n();
  return (
    <ActionButton url={`/api/deployments/${id}`} method="PATCH" body={{ incidentId: marked ? null : incidentId }} toast={t("common.saved")}>
      {t(marked ? "dep.notCause" : "dep.isCause")}
    </ActionButton>
  );
}
