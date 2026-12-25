"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { ActionButton, CheckField, DateTimeInput, ErrorNote, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useNewForm } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import type { Change } from "@/db/schema";
import type { ChangeAction } from "@/lib/ops/changes";
import { CHANGE_KINDS, CHANGE_RISKS } from "@/lib/ops/options";
import { cn } from "@/lib/utils";

type Choices = { services: { id: number; name: string }[]; members: { id: number; name: string }[] };

function ChangeForm({ change, services, members, onDone }: Choices & { change: Change | null; onDone: (id: number) => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({
    title: change?.title ?? "",
    description: change?.description ?? "",
    kind: change?.kind ?? "normal",
    risk: change?.risk ?? "medium",
    serviceIds: change?.serviceIds ?? [],
    plannedStart: change ? new Date(change.plannedStart).toISOString() : null,
    plannedEnd: change ? new Date(change.plannedEnd).toISOString() : null,
    implementationPlan: change?.implementationPlan ?? "",
    rollbackPlan: change?.rollbackPlan ?? "",
    impact: change?.impact ?? "",
    suppressAlerts: change?.suppressAlerts ?? true,
    implementerId: change?.implementerId ?? null,
  });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const toggle = (id: number) => set({ serviceIds: form.serviceIds.includes(id) ? form.serviceIds.filter((other) => other !== id) : [...form.serviceIds, id] });

  return (
    <SheetForm pending={pending} error={error} submit={t("common.save")} onSubmit={() => void run<{ change: { id: number } }>(change ? `/api/changes/${change.id}` : "/api/changes", { method: change ? "PATCH" : "POST", body: form }, { toast: t("common.saved"), then: (data) => onDone(data.change.id) })}>
      <Field label={t("ch.title")}>
        <input autoFocus={!change} required minLength={4} maxLength={200} className="input text-[14px]" value={form.title} onChange={(event) => set({ title: event.target.value })} />
      </Field>
      <Field label={t("ch.why")}>
        <textarea rows={3} maxLength={4000} className="input" value={form.description} onChange={(event) => set({ description: event.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("ch.kind")} hint={t(`ch.kind.${form.kind}.hint`)}>
          <select className="input" value={form.kind} onChange={(event) => set({ kind: event.target.value as Change["kind"] })}>
            {CHANGE_KINDS.map((value) => (
              <option key={value} value={value}>
                {t(`ch.kind.${value}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("ch.risk")}>
          <select className="input" value={form.risk} onChange={(event) => set({ risk: event.target.value as Change["risk"] })}>
            {CHANGE_RISKS.map((value) => (
              <option key={value} value={value}>
                {t(`ch.risk.${value}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("ch.start")}>
          <DateTimeInput required value={form.plannedStart} onChange={(plannedStart) => set({ plannedStart, ...(plannedStart && !form.plannedEnd ? { plannedEnd: new Date(new Date(plannedStart).getTime() + 7_200_000).toISOString() } : {}) })} />
        </Field>
        <Field label={t("ch.end")}>
          <DateTimeInput required value={form.plannedEnd} onChange={(plannedEnd) => set({ plannedEnd })} />
        </Field>
        <Field label={t("ch.implementer")}>
          <IdSelect value={form.implementerId} onChange={(implementerId) => set({ implementerId })} options={members.map((member) => ({ value: member.id, label: member.name }))} empty={t("ch.implementerMe")} />
        </Field>
      </div>
      {services.length > 0 ? (
        <div>
          <p className="label mb-1.5">{t("ch.services")}</p>
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
            {services.map((service) => (
              <button key={service.id} type="button" aria-pressed={form.serviceIds.includes(service.id)} onClick={() => toggle(service.id)} className={cn("rounded-control border px-2.5 py-1 text-[14px]", form.serviceIds.includes(service.id) ? "border-accent bg-accent text-accent-ink" : "border-line-strong hover:border-muted")}>
                {service.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <CheckField label={t("ch.suppress")} hint={t("ch.suppressHint")} checked={form.suppressAlerts} onChange={(suppressAlerts) => set({ suppressAlerts })} />
      <Field label={t("ch.impact")}>
        <textarea rows={2} maxLength={2000} className="input" value={form.impact} onChange={(event) => set({ impact: event.target.value })} />
      </Field>
      <Field label={t("ch.plan")} hint={t("ch.markdown")}>
        <textarea rows={7} maxLength={20000} className="input" value={form.implementationPlan} onChange={(event) => set({ implementationPlan: event.target.value })} />
      </Field>
      <Field label={t("ch.rollback")} hint={form.kind === "emergency" ? undefined : t("ch.rollbackHint")}>
        <textarea rows={5} maxLength={20000} className="input" value={form.rollbackPlan} onChange={(event) => set({ rollbackPlan: event.target.value })} />
      </Field>
    </SheetForm>
  );
}

export function NewChange(props: Choices) {
  const { t } = useI18n();
  const router = useRouter();
  const form = useNewForm();
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={form.show}>
        <Plus size={16} /> {t("ch.new")}
      </button>
      <Sheet wide open={form.open} onClose={form.close} title={t("ch.new")}>
        <ChangeForm {...props} change={null} onDone={(id) => router.push(`/changes/${id}`)} />
      </Sheet>
    </>
  );
}

export function EditChange({ change, canDelete, ...props }: Choices & { change: Change; canDelete: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
        <Pencil size={15} /> {t("common.edit")}
      </button>
      {canDelete ? (
        <ActionButton url={`/api/changes/${change.id}`} method="DELETE" confirm={t("common.deleteAsk")} then={() => router.push("/changes")}>
          {t("common.delete")}
        </ActionButton>
      ) : null}
      <Sheet wide open={open} onClose={() => setOpen(false)} title={change.ref}>
        <ChangeForm {...props} change={change} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

const PRIMARY: ChangeAction[] = ["submit", "approve", "start", "complete", "reopen"];
const NEEDS_NOTE: ChangeAction[] = ["reject", "fail"];
const TAKES_NOTE: ChangeAction[] = [...NEEDS_NOTE, "approve", "complete", "cancel"];

/** The next steps this person can take, one note field for all of them. */
export function ChangeActions({ id, seen, actions }: { id: number; seen: string; actions: ChangeAction[] }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [note, setNote] = useState("");
  const noted = actions.some((action) => TAKES_NOTE.includes(action));
  return (
    <div className="space-y-3 border-t border-line p-4">
      {noted ? <textarea rows={2} maxLength={2000} className="input" placeholder={t("ch.noteHint")} aria-label={t("ch.note")} value={note} onChange={(event) => setNote(event.target.value)} /> : null}
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <button
            key={action}
            type="button"
            disabled={pending || (NEEDS_NOTE.includes(action) && !note.trim())}
            title={NEEDS_NOTE.includes(action) && !note.trim() ? t("ch.noteRequired") : undefined}
            onClick={() => void run(`/api/changes/${id}`, { method: "POST", body: { action, note: note.trim() || null, seen } }, { toast: t("common.saved"), then: () => setNote("") })}
            className={cn("btn", PRIMARY.includes(action) ? "btn-primary" : NEEDS_NOTE.includes(action) ? "btn-danger" : "btn-ghost")}
          >
            {t(`ch.action.${action}`)}
          </button>
        ))}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
