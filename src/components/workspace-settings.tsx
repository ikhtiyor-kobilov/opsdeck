"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { CheckField, ErrorNote, Field, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Panel, PanelHeader } from "@/components/ui";
import { EFFECTS, type Effects } from "@/lib/preferences";

type Values = { workspaceName: string; effects: Effects; slaSev1Minutes: number; statusPagePublic: boolean };

export function WorkspaceSettings({ statusPageLocked, ...values }: Values & { statusPageLocked: boolean }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState<Values>(values);
  const { statusPagePublic, ...rest } = form;
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run("/api/settings", { method: "PATCH", body: statusPageLocked ? rest : { ...rest, statusPagePublic } }, { toast: t("common.saved") });
      }}
    >
      <Panel as="section">
        <PanelHeader title={t("gen.look")} />
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label={t("gen.name")} hint={t("gen.nameHint")}>
            <input maxLength={40} className="input" value={form.workspaceName} onChange={(event) => setForm({ ...form, workspaceName: event.target.value })} />
          </Field>
          <Field label={t("gen.effects")} hint={t("gen.effectsHint")}>
            <select className="input" value={form.effects} onChange={(event) => setForm({ ...form, effects: event.target.value as Effects })}>
              {EFFECTS.map((value) => (
                <option key={value} value={value}>
                  {t(`fx.${value}`)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Panel>
      <Panel as="section">
        <PanelHeader title={t("nav.operations")} />
        <div className="space-y-4 p-4">
          <Field label={t("gen.sla")} hint={t("gen.slaHint")} className="max-w-sm">
            <input type="number" required min={5} max={240} className="input" value={form.slaSev1Minutes} onChange={(event) => setForm({ ...form, slaSev1Minutes: Number(event.target.value) })} />
          </Field>
          {statusPageLocked ? <p className="text-[14px] text-muted">{t("gen.statusLocked")}</p> : <CheckField label={t("gen.statusPage")} hint={t("gen.statusPageHint")} checked={form.statusPagePublic} onChange={(checked) => setForm({ ...form, statusPagePublic: checked })} />}
        </div>
      </Panel>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("common.save")}
      </button>
    </form>
  );
}
