"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { ActionButton, ErrorNote, Field, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { AccentPicker } from "@/components/team-manager";
import { Time } from "@/components/time";
import type { listSessions } from "@/lib/auth";

export function ProfileForm({ zones, ...initial }: { name: string; team: string | null; timezone: string; accent: string; zones: string[] }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({ ...initial, team: initial.team ?? "" });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="space-y-4 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run("/api/profile", { method: "PATCH", body: { ...form, team: form.team || null } }, { toast: t("common.saved") });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("team.fullName")}>
          <input required minLength={2} maxLength={80} className="input" value={form.name} onChange={(event) => set({ name: event.target.value })} />
        </Field>
        <Field label={t("team.team")}>
          <input maxLength={80} className="input" value={form.team} onChange={(event) => set({ team: event.target.value })} />
        </Field>
        <Field label={t("common.timezone")} hint={t("pr.timezoneHint")}>
          <select className="input" value={form.timezone} onChange={(event) => set({ timezone: event.target.value })}>
            {zones.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        </Field>
        <div>
          <p className="label mb-1.5">{t("team.colour")}</p>
          <AccentPicker value={form.accent} onChange={(accent) => set({ accent })} />
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("common.save")}
      </button>
    </form>
  );
}

function browserName(agent: string | null) {
  for (const [needle, name] of [["Edg/", "Edge"], ["OPR/", "Opera"], ["Firefox", "Firefox"], ["Chrome", "Chrome"], ["Safari", "Safari"]] as const) {
    if (agent?.includes(needle)) return name;
  }
  return agent?.split(/[/ ]/)[0] || "?";
}

function systemName(agent: string | null) {
  for (const [needle, name] of [["Windows", "Windows"], ["Android", "Android"], ["iPhone", "iPhone"], ["iPad", "iPad"], ["Mac OS", "macOS"], ["Linux", "Linux"]] as const) {
    if (agent?.includes(needle)) return `, ${name}`;
  }
  return "";
}

export function Sessions({ sessions }: { sessions: Awaited<ReturnType<typeof listSessions>> }) {
  const { t } = useI18n();
  return (
    <>
      <ul className="divide-y divide-line">
        {sessions.map((session) => (
          <li key={session.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2.5 text-[14.5px]">
            <span className="flex-1 basis-48 font-medium">
              {browserName(session.userAgent)}
              {systemName(session.userAgent)}
              {session.current ? <span className="ml-2 font-normal text-ok">{t("pr.thisDevice")}</span> : null}
            </span>
            {session.ip && session.ip !== "direct" ? <span className="figure text-[13px] text-muted">{session.ip}</span> : null}
            <span className="text-muted">
              {t("pr.lastActive")} <Time value={session.lastActiveAt} style="relative" />
            </span>
          </li>
        ))}
      </ul>
      {sessions.length > 1 ? (
        <div className="border-t border-line p-4">
          <ActionButton url="/api/auth/sessions" method="DELETE" confirm={t("pr.signOutAsk")} toast={t("pr.signedOut")}>
            {t("pr.signOutOthers")}
          </ActionButton>
        </div>
      ) : null}
    </>
  );
}
