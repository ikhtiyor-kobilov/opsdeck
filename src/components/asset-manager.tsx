"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { CheckField, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useNewForm } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { RedirectingDelete } from "@/components/redirecting-delete";
import { changedFields } from "@/lib/client";
import { ASSET_KINDS, ASSET_STATUSES, ENVIRONMENTS, type AssetKind, type AssetStatus, type Environment } from "@/lib/ops/options";
import { toLocalInput } from "@/lib/time";

type Named = { id: number; name: string };
type Stored = {
  id: number; name: string; kind: AssetKind; status: AssetStatus; environment: Environment; addresses: string[]; os: string | null; cpuCores: number | null; memoryMb: number | null; diskGb: number | null; provider: string | null; location: string | null; serial: string | null; ownerTeam: string | null; serviceId: number | null; tags: string[]; notes: string | null; supportEndsOn: string | null; patchedAt: Date | null; rebootRequired: boolean;
};

const list = (value: string) => [...new Set(value.split(/[\s,]+/).filter(Boolean))];
const number = (value: string) => (value === "" ? null : Number(value));

function AssetForm({ asset, services, onDone }: { asset: Stored | null; services: Named[]; onDone: () => void }) {
  const { t, timeZone } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState(() => ({
    name: asset?.name ?? "", kind: asset?.kind ?? ("server" as AssetKind), status: asset?.status ?? ("active" as AssetStatus), environment: asset?.environment ?? ("production" as Environment),
    addresses: asset?.addresses.join(", ") ?? "", os: asset?.os ?? "", cpuCores: asset?.cpuCores ?? null, memoryGb: asset?.memoryMb ? Math.round((asset.memoryMb / 1024) * 10) / 10 : null, diskGb: asset?.diskGb ?? null,
    provider: asset?.provider ?? "", location: asset?.location ?? "", serial: asset?.serial ?? "", ownerTeam: asset?.ownerTeam ?? "", serviceId: asset?.serviceId ?? null,
    tags: asset?.tags.join(", ") ?? "", notes: asset?.notes ?? "", supportEndsOn: asset?.supportEndsOn ?? "", patchedOn: asset?.patchedAt ? toLocalInput(asset.patchedAt, timeZone).slice(0, 10) : "", rebootRequired: asset?.rebootRequired ?? false,
  }));
  const [opened] = useState(form);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const save = () => {
    const { addresses, tags, memoryGb, patchedOn, ...rest } = asset ? changedFields(form, opened) : form;
    const body = {
      ...rest,
      ...(addresses === undefined ? {} : { addresses: list(addresses) }),
      ...(tags === undefined ? {} : { tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean) }),
      ...(memoryGb === undefined ? {} : { memoryMb: memoryGb === null ? null : Math.round(memoryGb * 1024) }),
      ...(patchedOn === undefined ? {} : { patchedAt: patchedOn ? `${patchedOn}T00:00:00Z` : null }),
    };
    void run(asset ? `/api/assets/${asset.id}` : "/api/assets", { method: asset ? "PATCH" : "POST", body }, { toast: t("common.saved"), then: onDone });
  };
  const text = (key: "os" | "provider" | "location" | "serial" | "ownerTeam", max: number, placeholder?: string) => (
    <Field label={t(`as.${key}`)}>
      <input maxLength={max} placeholder={placeholder} className="input" value={form[key]} onChange={(event) => set({ [key]: event.target.value })} />
    </Field>
  );
  const choice = <T extends string>(key: "kind" | "status" | "environment", options: readonly T[], label: string, prefix: string) => (
    <Field label={label}>
      <select className="input" value={form[key]} onChange={(event) => set({ [key]: event.target.value })}>
        {options.map((value) => (
          <option key={value} value={value}>
            {t(`${prefix}.${value}`)}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <SheetForm pending={pending} error={error} submit={t("common.save")} onSubmit={save}>
      <Field label={t("common.name")} hint={t("as.nameHint")}>
        <input required maxLength={120} spellCheck={false} className="input figure" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        {choice("kind", ASSET_KINDS, t("as.kind"), "as.kind")}
        {choice("environment", ENVIRONMENTS, t("dep.environment"), "env")}
        {choice("status", ASSET_STATUSES, t("common.status"), "as.status")}
      </div>
      <Field label={t("as.addresses")} hint={t("rb.tagsHint")}>
        <input spellCheck={false} className="input figure" placeholder="10.0.4.12, 2001:db8::12" value={form.addresses} onChange={(event) => set({ addresses: event.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.service")}>
          <IdSelect value={form.serviceId} onChange={(serviceId) => set({ serviceId })} options={services.map((row) => ({ value: row.id, label: row.name }))} />
        </Field>
        {text("ownerTeam", 80)}
        {text("os", 120, "Ubuntu 24.04 LTS")}
        <Field label={t("as.supportEndsOn")} hint={t("as.supportHint")}>
          <input type="date" className="input" value={form.supportEndsOn} onChange={(event) => set({ supportEndsOn: event.target.value })} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("as.cpu")}>
          <input type="number" min={0} className="input" value={form.cpuCores ?? ""} onChange={(event) => set({ cpuCores: number(event.target.value) })} />
        </Field>
        <Field label={t("as.memory")}>
          <input type="number" min={0} step="any" className="input" value={form.memoryGb ?? ""} onChange={(event) => set({ memoryGb: number(event.target.value) })} />
        </Field>
        <Field label={t("as.disk")}>
          <input type="number" min={0} className="input" value={form.diskGb ?? ""} onChange={(event) => set({ diskGb: number(event.target.value) })} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {text("provider", 80, "Hetzner")}
        {text("location", 120, "fsn1-dc14")}
        {text("serial", 120)}
        <Field label={t("as.patchedAt")}>
          <input type="date" className="input" value={form.patchedOn} onChange={(event) => set({ patchedOn: event.target.value })} />
        </Field>
      </div>
      <Field label={t("rb.field.tags")} hint={t("rb.tagsHint")}>
        <input className="input" value={form.tags} onChange={(event) => set({ tags: event.target.value })} />
      </Field>
      <Field label={t("ch.note")} hint={t("as.notesHint")}>
        <textarea rows={3} maxLength={4000} className="input" value={form.notes} onChange={(event) => set({ notes: event.target.value })} />
      </Field>
      <CheckField label={t("as.issue.reboot")} checked={form.rebootRequired} onChange={(rebootRequired) => set({ rebootRequired })} />
    </SheetForm>
  );
}

export function NewAsset({ services }: { services: Named[] }) {
  const { t } = useI18n();
  const form = useNewForm();
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={form.show}>
        <Plus size={16} /> {t("as.new")}
      </button>
      <Sheet wide open={form.open} onClose={form.close} title={t("as.new")}>
        <AssetForm asset={null} services={services} onDone={form.close} />
      </Sheet>
    </>
  );
}

export function EditAsset({ asset, services, canDelete }: { asset: Stored; services: Named[]; canDelete: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
        <Pencil size={15} /> {t("common.edit")}
      </button>
      {canDelete ? <RedirectingDelete url={`/api/assets/${asset.id}`} to="/assets" /> : null}
      <Sheet wide open={open} onClose={() => setOpen(false)} title={asset.name}>
        <AssetForm asset={asset} services={services} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}
