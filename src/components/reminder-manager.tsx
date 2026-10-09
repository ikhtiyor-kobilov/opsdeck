"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlarmClock, Bell, Check, Clock, Loader2, Send, Trash2, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { api } from "@/lib/client";
import { cn, formatDateTime, relativeTime } from "@/lib/utils";

type ReminderRow = {
  id: number;
  title: string;
  notes: string | null;
  dueAt: string | Date;
  channelId: string;
  notifiedAt: string | Date | null;
  snoozedUntil: string | Date | null;
  incidentId: number | null;
  incidentRef: string | null;
  ownerName: string | null;
};

function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(
    date.getUTCHours(),
  )}:${pad(date.getUTCMinutes())}`;
}

export function ReminderForm({ canCreate }: { canCreate: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [form, setForm] = useState({
    title: "",
    notes: "",
    // eslint-disable-next-line react-hooks/purity -- default due time only needs to be "now-ish" at mount
    dueAt: toLocalInput(new Date(Date.now() + 30 * 60_000)),
    channelId: "app" as "app" | "telegram",
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canCreate) return;
    setPending(true);
    setError(null);
    const result = await api("/api/reminders", {
      method: "POST",
      body: {
        title: form.title,
        notes: form.notes || null,
        dueAt: new Date(form.dueAt).toISOString(),
        channelId: form.channelId,
      },
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setForm({ ...form, title: "", notes: "" });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="panel space-y-4 p-5">
      <div className="flex items-center gap-2">
        <AlarmClock size={15} className="text-accent" />
        <p className="text-[14px] font-semibold">{t("rem.new")}</p>
        {saved ? <span className="ml-auto text-[11px] text-emerald-300">{t("rem.saved")}</span> : null}
      </div>

      <label className="block">
        <span className="label mb-2 block">{t("rem.field.title")}</span>
        <input
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          className="input"
          required
          minLength={3}
          placeholder={t("rem.field.titleHint")}
        />
      </label>

      <label className="block">
        <span className="label mb-2 block">{t("rem.field.notes")}</span>
        <textarea
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
          className="input min-h-[70px] resize-y"
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="label mb-2 block">{t("rem.field.dueAt")}</span>
          <input
            type="datetime-local"
            value={form.dueAt}
            onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
            className="input"
            required
          />
        </label>
        <div>
          <span className="label mb-2 block">{t("rem.field.channel")}</span>
          <div className="flex gap-2">
            {(["app", "telegram"] as const).map((channel) => (
              <button
                key={channel}
                type="button"
                onClick={() => setForm({ ...form, channelId: channel })}
                className={cn(
                  "btn btn-sm flex-1",
                  form.channelId === channel ? "btn-primary" : "btn-ghost",
                )}
              >
                {channel === "app" ? <Bell size={13} /> : <Send size={13} />}
                {t(`rem.channel.${channel}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={pending || !canCreate} className="btn btn-primary w-full">
        {pending ? <Loader2 size={14} className="animate-spin" /> : <AlarmClock size={14} />}
        {t("rem.new")}
      </button>
      {!canCreate ? (
        <p className="text-[11px] text-faint">{t("err.forbidden")}</p>
      ) : null}
    </form>
  );
}

export function ReminderList({ open }: { open: ReminderRow[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pendingId, setPendingId] = useState<number | null>(null);

  const act = async (id: number, body: Record<string, unknown>) => {
    setPendingId(id);
    await api(`/api/reminders/${id}`, { method: "PATCH", body });
    setPendingId(null);
    router.refresh();
  };

  const remove = async (id: number) => {
    setPendingId(id);
    await api(`/api/reminders/${id}`, { method: "DELETE" });
    setPendingId(null);
    router.refresh();
  };

  if (open.length === 0) {
    return (
      <div className="panel px-5 py-10 text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-surface-2 text-faint ring-1 ring-line">
          <AlarmClock size={20} />
        </span>
        <p className="mt-3 text-[13.5px] font-semibold">{t("rem.noReminders")}</p>
        <p className="mx-auto mt-1 max-w-sm text-[12px] text-faint">{t("rem.noRemindersDesc")}</p>
      </div>
    );
  }

  // eslint-disable-next-line react-hooks/purity -- relative "overdue" display needs the real current time
  const now = Date.now();

  return (
    <ul className="space-y-2.5">
      {open.map((reminder) => {
        const due = new Date(reminder.dueAt).getTime();
        const overdue = due < now && !reminder.notifiedAt;
        const notified = Boolean(reminder.notifiedAt);
        return (
          <li
            key={reminder.id}
            className={cn(
              "panel group flex flex-wrap items-center gap-3 p-4 animate-fade-up",
              overdue && "border-rose-500/40",
              notified && "border-amber-400/30",
            )}
          >
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-xl ring-1",
                overdue
                  ? "bg-rose-500/15 text-rose-300 ring-rose-500/30"
                  : notified
                    ? "bg-amber-400/15 text-amber-300 ring-amber-400/30"
                    : "bg-accent/10 text-accent ring-accent/25",
              )}
            >
              <AlarmClock size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium">{reminder.title}</p>
              {reminder.notes ? (
                <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-muted">
                  {reminder.notes}
                </p>
              ) : null}
              <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-faint">
                <Clock size={11} />
                <span>{formatDateTime(reminder.dueAt)} UTC</span>
                <span>·</span>
                <span
                  className={cn(
                    overdue ? "text-rose-300" : notified ? "text-amber-300" : "text-accent",
                  )}
                >
                  {overdue
                    ? t("rem.overdueBy", { time: relativeTime(reminder.dueAt).replace(" ago", "") })
                    : t("rem.dueIn", { time: relativeTime(reminder.dueAt).replace("in ", "") })}
                </span>
                <span>·</span>
                <span>{t(`rem.channel.${reminder.channelId}`)}</span>
                {reminder.incidentRef ? (
                  <>
                    <span>·</span>
                    <Link
                      href={`/incidents/${reminder.incidentId}`}
                      className="text-accent link-underline"
                    >
                      {reminder.incidentRef}
                    </Link>
                  </>
                ) : null}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => act(reminder.id, { snoozeMinutes: 15 })}
                disabled={pendingId === reminder.id}
                className="btn btn-ghost btn-sm"
                title={t("rem.snooze")}
              >
                {pendingId === reminder.id ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Clock size={12} />
                )}
                <span className="hidden sm:inline">15m</span>
              </button>
              <button
                onClick={() => act(reminder.id, { done: true })}
                disabled={pendingId === reminder.id}
                className="btn btn-primary btn-sm"
              >
                <Check size={12} /> {t("rem.complete")}
              </button>
              <button
                onClick={() => remove(reminder.id)}
                className="text-faint opacity-0 transition group-hover:opacity-100 hover:text-rose-300"
                aria-label={t("common.remove")}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ReminderDoneList({
  done,
}: {
  done: Array<{ id: number; title: string; dueAt: string | Date; doneAt?: string | Date | null }>;
}) {
  const { t } = useI18n();
  if (done.length === 0) return null;
  return (
    <div className="panel overflow-hidden">
      <div className="border-b border-line px-5 py-3">
        <p className="text-[13.5px] font-semibold">{t("rem.completedList")}</p>
      </div>
      <ul className="divide-y divide-line/70">
        {done.map((reminder) => (
          <li key={reminder.id} className="flex items-center gap-3 px-5 py-2.5">
            <Check size={13} className="text-emerald-400" />
            <span className="min-w-0 flex-1 truncate text-[13px] text-faint line-through">
              {reminder.title}
            </span>
            <span className="font-mono text-[10.5px] text-faint">
              {formatDateTime(reminder.dueAt)}
            </span>
            <button
              onClick={async () => {
                await api(`/api/reminders/${reminder.id}`, { method: "DELETE" });
                // router refresh handled by parent
                window.location.reload();
              }}
              className="text-faint transition hover:text-rose-300"
              aria-label={t("common.remove")}
            >
              <X size={12} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
