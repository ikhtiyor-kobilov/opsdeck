"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { ActionButton, CheckField, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Panel, PanelHeader } from "@/components/ui";
import type { EscalationPolicy, EscalationStep } from "@/db/schema";
import { SEVERITIES } from "@/lib/ops/options";

type Named = { id: number; name: string };
type Role = { key: string; label: string };
type Labels = { members: Named[]; roles: Role[]; schedules: Named[] };

function useTargetLabel({ members, roles, schedules }: Labels) {
  const { t } = useI18n();
  return (target: string) => {
    const [type, ...rest] = target.split(":");
    const value = rest.join(":");
    if (type === "role") return t("esc.role", { role: roles.find((role) => role.key === value)?.label ?? value });
    if (type === "schedule") return t("esc.schedule", { name: schedules.find((row) => String(row.id) === value)?.name ?? t("esc.unknown") });
    if (type === "user") return members.find((member) => String(member.id) === value)?.name ?? t("esc.unknown");
    return t("esc.channel");
  };
}

/** The steps as a time line: when each one fires and who it reaches. */
function Steps({ steps, ...labels }: Labels & { steps: EscalationStep[] }) {
  const { t } = useI18n();
  const label = useTargetLabel(labels);
  return (
    <ol className="flex flex-wrap items-stretch gap-y-2">
      {[...steps]
        .sort((a, b) => a.delayMinutes - b.delayMinutes)
        .map((step, index) => (
          <li key={index} className="flex items-center">
            {index > 0 ? <span className="h-0.5 w-6 bg-line-strong" aria-hidden /> : null}
            <span className="rounded-control border border-line-strong px-3 py-1.5">
              <span className="block text-[14px] font-semibold leading-tight">{step.delayMinutes === 0 ? t("esc.atOnce") : t("esc.after", { count: step.delayMinutes })}</span>
              <span className="block text-[14px]">{label(step.target)}</span>
            </span>
          </li>
        ))}
    </ol>
  );
}

function StepTarget({ value, onChange, members, roles, schedules }: Labels & { value: string; onChange: (target: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="flex min-w-40 flex-1">
      <select className="input" aria-label={t("esc.who")} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="channel">{t("esc.channel")}</option>
        {schedules.length > 0 ? (
          <optgroup label={t("nav.oncall")}>
            {schedules.map((row) => (
              <option key={row.id} value={`schedule:${row.id}`}>
                {t("esc.schedule", { name: row.name })}
              </option>
            ))}
          </optgroup>
        ) : null}
        <optgroup label={t("team.role")}>
          {roles.map((role) => (
            <option key={role.key} value={`role:${role.key}`}>
              {t("esc.role", { role: role.label })}
            </option>
          ))}
        </optgroup>
        <optgroup label={t("nav.team")}>
          {members.map((member) => (
            <option key={member.id} value={`user:${member.id}`}>
              {member.name}
            </option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}

function PolicyForm({ policy, services, onDone, fallback, ...labels }: Labels & { policy: EscalationPolicy | null; services: Named[]; fallback: EscalationStep[]; onDone: () => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({ name: policy?.name ?? "", serviceId: policy?.serviceId ?? null, minSeverity: policy?.minSeverity ?? "warning", active: policy?.active ?? true, steps: policy?.steps ?? fallback });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const step = (index: number, patch: Partial<EscalationStep>) => set({ steps: form.steps.map((old, i) => (i === index ? { ...old, ...patch } : old)) });
  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t("common.save")}
      onSubmit={() => void run(policy ? `/api/escalation-policies/${policy.id}` : "/api/escalation-policies", { method: policy ? "PATCH" : "POST", body: form }, { toast: t("common.saved"), then: onDone })}
      extra={
        policy ? (
          <ActionButton url={`/api/escalation-policies/${policy.id}`} method="DELETE" confirm={t("common.deleteAsk")} then={onDone}>
            {t("common.delete")}
          </ActionButton>
        ) : null
      }
    >
      <Field label={t("common.name")}>
        <input autoFocus={!policy} required minLength={2} maxLength={80} className="input" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.service")} hint={t("esc.serviceHint")}>
          <IdSelect value={form.serviceId} onChange={(serviceId) => set({ serviceId })} options={services.map((service) => ({ value: service.id, label: service.name }))} empty={t("esc.allServices")} />
        </Field>
        <Field label={t("esc.minSeverity")}>
          <select className="input" value={form.minSeverity} onChange={(event) => set({ minSeverity: event.target.value as EscalationPolicy["minSeverity"] })}>
            {SEVERITIES.map((value) => (
              <option key={value} value={value}>
                {t(`al.sev.${value}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div>
        <p className="label mb-1.5">{t("esc.steps")}</p>
        <ol className="space-y-2">
          {form.steps.map((item, index) => (
            <li key={index} className="flex flex-wrap items-center gap-2">
              <input type="number" required min={0} max={1440} className="input w-20" aria-label={t("esc.delay")} value={item.delayMinutes} onChange={(event) => step(index, { delayMinutes: Number(event.target.value) })} />
              <span className="text-[14px] text-muted">{t("esc.minutes")}</span>
              <StepTarget {...labels} value={item.target} onChange={(target) => step(index, { target })} />
              <button type="button" disabled={form.steps.length === 1} aria-label={t("common.remove")} className="btn btn-ghost btn-sm px-2" onClick={() => set({ steps: form.steps.filter((_, i) => i !== index) })}>
                <X size={14} />
              </button>
            </li>
          ))}
        </ol>
        <button type="button" disabled={form.steps.length >= 10} className="btn btn-ghost btn-sm mt-2" onClick={() => set({ steps: [...form.steps, { delayMinutes: (form.steps.at(-1)?.delayMinutes ?? 0) + 10, target: "role:admin" }] })}>
          <Plus size={14} /> {t("esc.addStep")}
        </button>
      </div>
      <CheckField label={t("esc.active")} checked={form.active} onChange={(active) => set({ active })} />
    </SheetForm>
  );
}

export function EscalationPolicies({ policies, services, members, roles, schedules, fallback }: Labels & { policies: EscalationPolicy[]; services: Named[]; fallback: EscalationStep[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<EscalationPolicy | "new" | null>(null);
  const hasDefault = policies.some((policy) => policy.active && policy.serviceId === null);
  return (
    <Panel as="section">
      <PanelHeader
        title={t("int.tab.escalation")}
        subtitle={t("esc.hint")}
        action={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen("new")}>
            <Plus size={15} /> {t("esc.new")}
          </button>
        }
      />
      <ul className="divide-y divide-line">
        {policies.map((policy) => (
          <li key={policy.id} className="space-y-3 px-4 py-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className="flex-1 text-[14px] font-medium">
                {policy.name}
                <span className="ml-3 text-[14px] font-normal text-muted">
                  {services.find((service) => service.id === policy.serviceId)?.name ?? t("esc.allServices")}, {t("esc.from", { severity: t(`al.sev.${policy.minSeverity}`).toLowerCase() })}
                  {policy.active ? "" : `, ${t("common.off").toLowerCase()}`}
                </span>
              </p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(policy)}>
                {t("common.edit")}
              </button>
            </div>
            <Steps steps={policy.steps} members={members} roles={roles} schedules={schedules} />
          </li>
        ))}
        {hasDefault ? null : (
          <li className="space-y-3 px-4 py-4">
            <p className="text-[14px] font-medium">
              {t("esc.builtIn")} <span className="ml-3 text-[14px] font-normal text-muted">{t("esc.builtInHint")}</span>
            </p>
            <Steps steps={fallback} members={members} roles={roles} schedules={schedules} />
          </li>
        )}
      </ul>
      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open === "new" || open === null ? t("esc.new") : open.name}>
        {open ? <PolicyForm key={open === "new" ? "new" : open.id} policy={open === "new" ? null : open} services={services} members={members} roles={roles} schedules={schedules} fallback={fallback} onDone={() => setOpen(null)} /> : null}
      </Sheet>
    </Panel>
  );
}
