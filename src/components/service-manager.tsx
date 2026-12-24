"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { Field, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { RedirectingDelete } from "@/components/redirecting-delete";
import type { Service } from "@/db/schema";
import { changedFields } from "@/lib/client";
import { SERVICE_STATUS, TIER_KEYS, cn, type ServiceStatusKey } from "@/lib/utils";

export function ServiceHealth({ id, status, editable }: { id: number; status: ServiceStatusKey; editable: boolean }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const lamp = <span className={cn("lamp size-3", SERVICE_STATUS[status].dot)} />;
  if (!editable) {
    return (
      <span className="flex items-center gap-2.5 text-[14px]">
        {lamp} {t(`svc.${status}`)}
      </span>
    );
  }
  return (
    <span className="block">
      <span className="flex items-center gap-2.5">
        {lamp}
        <select className="input min-h-8 py-1 max-md:min-w-[132px]" aria-label={t("svcs.health")} disabled={pending} value={status} onChange={(event) => void run(`/api/services/${id}`, { method: "PATCH", body: { status: event.target.value } }, { toast: t("common.saved") })}>
          {(Object.keys(SERVICE_STATUS) as ServiceStatusKey[]).map((value) => (
            <option key={value} value={value}>
              {t(`svc.${value}`)}
            </option>
          ))}
        </select>
      </span>
      {error ? <span role="alert" className="text-[13px] text-danger">{error}</span> : null}
    </span>
  );
}

function ServiceForm({ service, onDone }: { service: Service | null; onDone: (slug: string) => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({
    name: service?.name ?? "",
    description: service?.description ?? "",
    tier: service?.tier ?? "medium",
    ownerTeam: service?.ownerTeam ?? "",
    channel: service?.channel ?? "",
    dashboardUrl: service?.dashboardUrl ?? "",
    logsUrl: service?.logsUrl ?? "",
    repoUrl: service?.repoUrl ?? "",
  });
  const [opened] = useState(form);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <SheetForm pending={pending} error={error} submit={t("common.save")} onSubmit={() => void run<{ service: { slug: string } }>(service ? `/api/services/${service.id}` : "/api/services", { method: service ? "PATCH" : "POST", body: service ? changedFields(form, opened) : form }, { toast: t("common.saved"), then: (data) => onDone(data.service.slug) })}>
      <Field label={t("common.name")}>
        <input autoFocus={!service} required minLength={2} maxLength={80} className="input text-[15px]" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <Field label={t("common.description")}>
        <textarea rows={3} maxLength={600} className="input" value={form.description} onChange={(event) => set({ description: event.target.value })} />
      </Field>
      <Field label={t("svcs.field.tier")} hint={t(`tier.${form.tier}.hint`)}>
        <select className="input" value={form.tier} onChange={(event) => set({ tier: event.target.value as Service["tier"] })}>
          {TIER_KEYS.map((value) => (
            <option key={value} value={value}>
              {t(`tier.${value}`)}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("svcs.field.team")}>
          <input maxLength={80} className="input" value={form.ownerTeam} onChange={(event) => set({ ownerTeam: event.target.value })} />
        </Field>
        <Field label={t("svcs.field.channel")} hint={t("svcs.channelHint")}>
          <input maxLength={120} className="input" value={form.channel} onChange={(event) => set({ channel: event.target.value })} />
        </Field>
      </div>
      {(["dashboardUrl", "logsUrl", "repoUrl"] as const).map((key) => (
        <Field key={key} label={t(`svcs.field.${key}`)}>
          <input type="url" maxLength={500} placeholder="https://" className="input" value={form[key]} onChange={(event) => set({ [key]: event.target.value })} />
        </Field>
      ))}
    </SheetForm>
  );
}

export function NewService() {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        <Plus size={16} /> {t("svcs.new")}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("svcs.new")}>
        <ServiceForm service={null} onDone={(slug) => router.push(`/services/${slug}`)} />
      </Sheet>
    </>
  );
}

export function EditService({ service, canDelete }: { service: Service; canDelete: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
        <Pencil size={15} /> {t("common.edit")}
      </button>
      {canDelete ? <RedirectingDelete url={`/api/services/${service.id}`} to="/services" /> : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={service.name}>
        <ServiceForm service={service} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}
