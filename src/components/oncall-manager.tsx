"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus, UserCheck, X } from "lucide-react";
import { ActionButton, CheckField, DateTimeInput, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useNewForm } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import type { ScheduleLayer } from "@/lib/ops/oncall";
import { changedFields } from "@/lib/client";
import { dayKey, timeZones } from "@/lib/time";

export type Member = { id: number; name: string };
type ScheduleInput = { name: string; description: string; timezone: string; layers: ScheduleLayer[] };
type Stored = { id: number; name: string; description: string | null; timezone: string; layers: ScheduleLayer[] };

const WEEK = [1, 2, 3, 4, 5, 6, 7];
const SHIFT_DAYS = [1, 2, 3, 7, 14, 28];

function thisMonday(timeZone: string) {
  const today = new Date(`${dayKey(new Date(), timeZone)}T00:00:00Z`);
  today.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  return today.toISOString().slice(0, 10);
}

function LayerFields({ layer, members, onChange, onRemove }: { layer: ScheduleLayer; members: Member[]; onChange: (patch: Partial<ScheduleLayer>) => void; onRemove: (() => void) | null }) {
  const { t } = useI18n();
  const move = (index: number, by: number) => {
    const userIds = [...layer.userIds];
    [userIds[index], userIds[index + by]] = [userIds[index + by]!, userIds[index]!];
    onChange({ userIds });
  };
  const rest = members.filter((member) => !layer.userIds.includes(member.id));
  return (
    <fieldset className="space-y-3 rounded-control border border-line p-4">
      <div className="flex items-end gap-2">
        <Field label={t("oc.layer")} className="flex-1">
          <input required maxLength={60} className="input" value={layer.name} onChange={(event) => onChange({ name: event.target.value })} />
        </Field>
        {onRemove ? (
          <button type="button" aria-label={t("common.remove")} className="btn btn-ghost px-2.5" onClick={onRemove}>
            <X size={15} />
          </button>
        ) : null}
      </div>
      <div>
        <p className="label mb-1.5">{t("oc.people")}</p>
        <ol className="space-y-1">
          {layer.userIds.map((id, index) => (
            <li key={id} className="flex items-center gap-2 rounded-control bg-surface-2 py-1 pl-3 pr-1 text-[14px]">
              <span className="figure w-5 text-muted">{index + 1}</span>
              <span className="min-w-0 flex-1 truncate">{members.find((member) => member.id === id)?.name ?? t("esc.unknown")}</span>
              <button type="button" className="tool" disabled={index === 0} aria-label={t("oc.moveUp")} onClick={() => move(index, -1)}>
                <ArrowUp size={14} />
              </button>
              <button type="button" className="tool" disabled={index === layer.userIds.length - 1} aria-label={t("oc.moveDown")} onClick={() => move(index, 1)}>
                <ArrowDown size={14} />
              </button>
              <button type="button" className="tool" aria-label={t("common.remove")} onClick={() => onChange({ userIds: layer.userIds.filter((other) => other !== id) })}>
                <X size={14} />
              </button>
            </li>
          ))}
        </ol>
        {rest.length > 0 ? <IdSelect className="mt-1.5" label={t("oc.addPerson")} value={null} empty={t("oc.addPerson")} options={rest.map((member) => ({ value: member.id, label: member.name }))} onChange={(id) => id && onChange({ userIds: [...layer.userIds, id] })} /> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("oc.shiftLength")}>
          <select className="input" value={layer.shiftDays} onChange={(event) => onChange({ shiftDays: Number(event.target.value) })}>
            {[...new Set([...SHIFT_DAYS, layer.shiftDays])].sort((a, b) => a - b).map((days) => (
              <option key={days} value={days}>
                {t("oc.days", { count: days })}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("oc.handoff")}>
          <input type="time" required className="input" value={layer.handoff} onChange={(event) => onChange({ handoff: event.target.value })} />
        </Field>
        <Field label={t("oc.startsOn")}>
          <input type="date" required className="input" value={layer.startsOn} onChange={(event) => onChange({ startsOn: event.target.value })} />
        </Field>
      </div>
      <CheckField label={t("oc.window")} hint={t("oc.windowHint")} checked={Boolean(layer.window)} onChange={(on) => onChange({ window: on ? { days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" } : null })} />
      {layer.window ? (
        <div className="flex flex-wrap items-center gap-2">
          {WEEK.map((day) => {
            const on = layer.window!.days.includes(day);
            return (
              <button key={day} type="button" aria-pressed={on} className={on ? "btn btn-primary btn-sm px-2.5" : "btn btn-ghost btn-sm px-2.5"} onClick={() => onChange({ window: { ...layer.window!, days: on ? layer.window!.days.filter((other) => other !== day) : [...layer.window!.days, day].sort() } })}>
                {t(`oc.weekday.${day}`)}
              </button>
            );
          })}
          <span className="flex items-center gap-2">
            <input type="time" required aria-label={t("ch.start")} className="input w-28" value={layer.window.from} onChange={(event) => onChange({ window: { ...layer.window!, from: event.target.value } })} />
            –
            <input type="time" required aria-label={t("ch.end")} className="input w-28" value={layer.window.to} onChange={(event) => onChange({ window: { ...layer.window!, to: event.target.value } })} />
          </span>
        </div>
      ) : null}
    </fieldset>
  );
}

function ScheduleForm({ schedule, members, onDone }: { schedule: Stored | null; members: Member[]; onDone: () => void }) {
  const { t, timeZone } = useI18n();
  const { run, pending, error } = useAction();
  const blank = (number: number): ScheduleLayer => ({ id: crypto.randomUUID(), name: number === 1 ? t("oc.primary") : `${t("oc.layer")} ${number}`, userIds: [], startsOn: thisMonday(timeZone), handoff: "09:00", shiftDays: 7, window: null });
  const [form, setForm] = useState<ScheduleInput>(() => ({ name: schedule?.name ?? "", description: schedule?.description ?? "", timezone: schedule?.timezone ?? timeZone, layers: schedule?.layers ?? [blank(1)] }));
  const [opened] = useState(form);
  const set = (patch: Partial<ScheduleInput>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t("common.save")}
      onSubmit={() => void run(schedule ? `/api/oncall/${schedule.id}` : "/api/oncall", { method: schedule ? "PATCH" : "POST", body: schedule ? changedFields(form, opened) : form }, { toast: t("common.saved"), then: onDone })}
      extra={
        schedule ? (
          <ActionButton url={`/api/oncall/${schedule.id}`} method="DELETE" confirm={t("common.deleteAsk")} then={onDone}>
            {t("common.delete")}
          </ActionButton>
        ) : null
      }
    >
      <Field label={t("common.name")}>
        <input autoFocus={!schedule} required minLength={2} maxLength={100} className="input" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.description")}>
          <input maxLength={500} className="input" value={form.description} onChange={(event) => set({ description: event.target.value })} />
        </Field>
        <Field label={t("common.timezone")}>
          <select className="input" value={form.timezone} onChange={(event) => set({ timezone: event.target.value })}>
            {timeZones(form.timezone).map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        </Field>
      </div>
      <p className="text-[13px] text-muted">{t("oc.layersHint")}</p>
      {form.layers.map((layer, index) => (
        <LayerFields
          key={layer.id}
          layer={layer}
          members={members}
          onChange={(patch) => set({ layers: form.layers.map((other, i) => (i === index ? { ...other, ...patch } : other)) })}
          onRemove={form.layers.length > 1 ? () => set({ layers: form.layers.filter((_, i) => i !== index) }) : null}
        />
      ))}
      {form.layers.length < 6 ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ layers: [...form.layers, blank(form.layers.length + 1)] })}>
          <Plus size={14} /> {t("oc.addLayer")}
        </button>
      ) : null}
    </SheetForm>
  );
}

export function NewSchedule({ members }: { members: Member[] }) {
  const { t } = useI18n();
  const form = useNewForm();
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={form.show}>
        <Plus size={16} /> {t("oc.new")}
      </button>
      <Sheet wide open={form.open} onClose={form.close} title={t("oc.new")}>
        <ScheduleForm schedule={null} members={members} onDone={form.close} />
      </Sheet>
    </>
  );
}

export function EditSchedule({ schedule, members }: { schedule: Stored; members: Member[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        <Pencil size={14} /> {t("common.edit")}
      </button>
      <Sheet wide open={open} onClose={() => setOpen(false)} title={schedule.name}>
        <ScheduleForm schedule={schedule} members={members} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

function OverrideForm({ scheduleId, members, me, onDone }: { scheduleId: number; members: Member[]; me: number; onDone: () => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState(() => {
    const start = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000);
    return { userId: me as number | null, startsAt: start.toISOString() as string | null, endsAt: new Date(start.getTime() + 8 * 3_600_000).toISOString() as string | null, reason: "" };
  });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <SheetForm pending={pending} error={error} submit={t("common.save")} onSubmit={() => void run(`/api/oncall/${scheduleId}/overrides`, { method: "POST", body: form }, { toast: t("common.saved"), then: onDone })}>
      <p className="text-[14px] text-muted">{t("oc.overrideHint")}</p>
      <Field label={t("oc.who")}>
        <IdSelect required value={form.userId} onChange={(userId) => set({ userId })} options={members.map((member) => ({ value: member.id, label: member.name }))} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("ch.start")}>
          <DateTimeInput required value={form.startsAt} onChange={(startsAt) => set({ startsAt })} />
        </Field>
        <Field label={t("ch.end")}>
          <DateTimeInput required value={form.endsAt} onChange={(endsAt) => set({ endsAt })} />
        </Field>
      </div>
      <Field label={t("oc.reason")}>
        <input maxLength={200} className="input" value={form.reason} onChange={(event) => set({ reason: event.target.value })} />
      </Field>
    </SheetForm>
  );
}

/** Swap a shift, or take the running one at once. `until` is the end of the running shift. */
export function ShiftActions({ scheduleId, members, me, until, mine }: { scheduleId: number; members: Member[]; me: number; until: string | null; mine: boolean }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState(false);
  const take = () => {
    const now = Date.now();
    // Without a shift to take over, eight hours: long enough for a night, short enough to be noticed.
    const endsAt = until ?? new Date(now + 8 * 3_600_000).toISOString();
    void run(`/api/oncall/${scheduleId}/overrides`, { method: "POST", body: { userId: me, startsAt: new Date(now).toISOString(), endsAt, reason: null } }, { toast: t("oc.taken") });
  };
  return (
    <>
      {mine ? null : (
        <button type="button" disabled={pending} className="btn btn-ghost btn-sm" onClick={take}>
          <UserCheck size={14} /> {t("oc.take")}
        </button>
      )}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        {t("oc.override")}
      </button>
      {error ? <span role="alert" className="text-[13px] text-danger">{error}</span> : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("oc.override")}>
        <OverrideForm scheduleId={scheduleId} members={members} me={me} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}
