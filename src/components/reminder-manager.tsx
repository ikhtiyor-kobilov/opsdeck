"use client";

import { useState } from "react";
import { Check, Loader2, Trash2 } from "lucide-react";
import { ActionButton, DateTimeInput, ErrorNote, Field, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { SectionLink } from "@/components/section-link";
import { Time } from "@/components/time";
import type { listReminders } from "@/lib/queries";
import { cn } from "@/lib/utils";

const PRESETS = [15, 30, 60, 240];

export function NewReminder({ telegramReady }: { telegramReady: boolean }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({ title: "", notes: "", dueAt: null as string | null, channelId: telegramReady ? "telegram" : "app" });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="panel space-y-4 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run("/api/reminders", { method: "POST", body: form }, { toast: t("rem.saved"), then: () => set({ title: "", notes: "", dueAt: null }) });
      }}
    >
      <Field label={t("rem.field.title")}>
        <input required minLength={3} maxLength={200} className="input text-[15px]" placeholder={t("rem.field.titleHint")} value={form.title} onChange={(event) => set({ title: event.target.value })} />
      </Field>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <Field label={t("rem.field.dueAt")} className="w-56">
          <DateTimeInput required value={form.dueAt} onChange={(dueAt) => set({ dueAt })} />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((minutes) => (
            <button key={minutes} type="button" className="btn btn-ghost" onClick={() => set({ dueAt: new Date(Date.now() + minutes * 60_000).toISOString() })}>
              {t(minutes < 60 ? "rem.inMinutes" : "rem.inHours", { count: minutes < 60 ? minutes : minutes / 60 })}
            </button>
          ))}
        </div>
        <Field label={t("rem.field.channel")} className="w-52">
          <select className="input" value={form.channelId} onChange={(event) => set({ channelId: event.target.value })}>
            <option value="app">{t("rem.channel.app")}</option>
            <option value="telegram" disabled={!telegramReady}>
              {t("rem.channel.telegram")}
            </option>
          </select>
        </Field>
      </div>
      <Field label={t("rem.field.notes")}>
        <textarea rows={2} maxLength={1000} className="input" value={form.notes} onChange={(event) => set({ notes: event.target.value })} />
      </Field>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("rem.new")}
      </button>
    </form>
  );
}

type Reminder = Awaited<ReturnType<typeof listReminders>>["open"][number];

export function ReminderRow({ reminder, ringing, canManage }: { reminder: Reminder; ringing: boolean; canManage: boolean }) {
  const { t } = useI18n();
  const url = `/api/reminders/${reminder.id}`;
  const due = reminder.snoozedUntil ?? reminder.dueAt;
  return (
    <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", ringing && "bg-solar/15")}>
      <div className="w-32">
        <Time value={due} style="relative" className={cn("block text-[14.5px] font-semibold leading-tight", ringing && "text-danger")} />
        <Time value={due} className="text-[13px] text-muted" />
      </div>
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-[15px] font-medium">{reminder.title}</p>
        {reminder.notes ? <p className="whitespace-pre-line text-[14px] text-muted">{reminder.notes}</p> : null}
        <p className="text-[13px] text-muted">
          {t(`rem.channel.${reminder.channelId}`)}
          {reminder.incidentId ? (
            <>
              {", "}
              <SectionLink href={`/incidents/${reminder.incidentId}`} className="link">
                {reminder.incidentRef}
              </SectionLink>
            </>
          ) : null}
        </p>
      </div>
      {canManage ? (
        <div className="flex items-start gap-1.5">
          {[15, 60].map((minutes) => (
            <ActionButton key={minutes} url={url} method="PATCH" body={{ snoozeMinutes: minutes }} toast={t("rem.snoozed")}>
              {t(minutes < 60 ? "rem.plusMinutes" : "rem.plusHours", { count: minutes < 60 ? minutes : minutes / 60 })}
            </ActionButton>
          ))}
          <ActionButton url={url} method="PATCH" body={{ done: true }} className="btn btn-primary btn-sm">
            <Check size={15} /> {t("rem.markDone")}
          </ActionButton>
          <ActionButton url={url} method="DELETE" confirm={t("common.deleteAsk")} title={t("common.delete")} className="btn btn-ghost btn-sm px-2">
            <Trash2 size={14} />
          </ActionButton>
        </div>
      ) : null}
    </li>
  );
}
