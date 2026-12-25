"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { ActionButton, CheckField, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useNewForm } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { CodeBlock, SecretOnce } from "@/components/secret";
import { changedFields } from "@/lib/client";
import { SEVERITIES } from "@/lib/ops/options";

type Named = { id: number; name: string };
export type BackupChoices = { services: Named[]; assets: Named[]; runbooks: { id: number; title: string }[]; origin: string };
type Stored = { id: number; name: string; description: string | null; method: string | null; destination: string | null; rpoHours: number; rtoMinutes: number | null; retentionDays: number | null; offsite: boolean; encrypted: boolean; immutable: boolean; restoreTestDays: number; serviceId: number | null; assetId: number | null; runbookId: number | null; severity: (typeof SEVERITIES)[number]; active: boolean };

function TokenGuide({ token, origin }: { token: string; origin: string }) {
  const { t } = useI18n();
  return (
    <div className="space-y-4 p-5">
      <SecretOnce label={t("bk.token")} value={token} />
      <p className="text-[14px] text-muted">{t("bk.tokenHint")}</p>
      <CodeBlock>{`#!/bin/bash
# BACKUP_TOKEN comes from a file with chmod 600
set -uo pipefail
started=$SECONDS
file=/backups/app-$(date +%F).dump
pg_dump -Fc -d app -f "$file" && pg_restore -l "$file" > /dev/null
status=$([ $? -eq 0 ] && echo success || echo failure)
curl -fsS -m 20 --retry 3 ${origin}/api/ingest/backup \\
  -H "authorization: Bearer $BACKUP_TOKEN" -H "content-type: application/json" \\
  -d "{\\"status\\":\\"$status\\",\\"sizeBytes\\":$(stat -c %s "$file" 2>/dev/null || echo 0),\\"durationSeconds\\":$((SECONDS-started))}"`}</CodeBlock>
    </div>
  );
}

function BackupForm({ job, services, assets, runbooks, onDone, onToken }: Omit<BackupChoices, "origin"> & { job: Stored | null; onDone: () => void; onToken: (token: string) => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState(() => ({
    name: job?.name ?? "", description: job?.description ?? "", method: job?.method ?? "", destination: job?.destination ?? "", rpoHours: job?.rpoHours ?? 26, rtoMinutes: job?.rtoMinutes ?? null, retentionDays: job?.retentionDays ?? null,
    offsite: job?.offsite ?? false, encrypted: job?.encrypted ?? false, immutable: job?.immutable ?? false, restoreTestDays: job?.restoreTestDays ?? 90, serviceId: job?.serviceId ?? null, assetId: job?.assetId ?? null, runbookId: job?.runbookId ?? null, severity: job?.severity ?? ("critical" as const), active: job?.active ?? true,
  }));
  const [opened] = useState(form);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const amount = (key: "rtoMinutes" | "retentionDays" | "rpoHours" | "restoreTestDays", required: boolean, hint?: string) => (
    <Field label={t(`bk.${key}`)} hint={hint}>
      <input type="number" min={1} required={required} className="input" value={form[key] ?? ""} onChange={(event) => set({ [key]: event.target.value ? Number(event.target.value) : null })} />
    </Field>
  );
  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t("common.save")}
      onSubmit={() => void run<{ token?: string }>(job ? `/api/backups/${job.id}` : "/api/backups", { method: job ? "PATCH" : "POST", body: job ? changedFields(form, opened) : form }, { toast: t("common.saved"), then: ({ token }) => (token ? onToken(token) : onDone()) })}
      extra={
        job ? (
          <ActionButton url={`/api/backups/${job.id}`} method="DELETE" confirm={t("bk.deleteAsk")} then={onDone}>
            {t("common.delete")}
          </ActionButton>
        ) : null
      }
    >
      <Field label={t("common.name")}>
        <input required minLength={2} maxLength={100} className="input" placeholder="payments-db" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("bk.method")}>
          <input maxLength={80} className="input" placeholder="pgBackRest, restic, WAL-G" value={form.method} onChange={(event) => set({ method: event.target.value })} />
        </Field>
        <Field label={t("bk.destination")}>
          <input maxLength={200} className="input" placeholder="s3://backups/payments" value={form.destination} onChange={(event) => set({ destination: event.target.value })} />
        </Field>
        {amount("rpoHours", true, t("bk.rpoHint"))}
        {amount("rtoMinutes", false, t("bk.rtoHint"))}
        {amount("retentionDays", false)}
        {amount("restoreTestDays", true, t("bk.restoreTestHint"))}
        <Field label={t("common.service")}>
          <IdSelect value={form.serviceId} onChange={(serviceId) => set({ serviceId })} options={services.map((row) => ({ value: row.id, label: row.name }))} />
        </Field>
        <Field label={t("mon.asset")}>
          <IdSelect value={form.assetId} onChange={(assetId) => set({ assetId })} options={assets.map((row) => ({ value: row.id, label: row.name }))} />
        </Field>
        <Field label={t("bk.runbook")}>
          <IdSelect value={form.runbookId} onChange={(runbookId) => set({ runbookId })} options={runbooks.map((row) => ({ value: row.id, label: row.title }))} />
        </Field>
        <Field label={t("mon.severity")}>
          <select className="input" value={form.severity} onChange={(event) => set({ severity: event.target.value as typeof form.severity })}>
            {SEVERITIES.map((value) => (
              <option key={value} value={value}>
                {t(`al.sev.${value}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid gap-3 border-t border-line pt-4">
        <CheckField label={t("bk.check.offsite")} hint={t("bk.offsiteHint")} checked={form.offsite} onChange={(offsite) => set({ offsite })} />
        <CheckField label={t("bk.check.immutable")} hint={t("bk.immutableHint")} checked={form.immutable} onChange={(immutable) => set({ immutable })} />
        <CheckField label={t("bk.check.encrypted")} checked={form.encrypted} onChange={(encrypted) => set({ encrypted })} />
        <CheckField label={t("bk.active")} checked={form.active} onChange={(active) => set({ active })} />
      </div>
    </SheetForm>
  );
}

export function NewBackup({ origin, ...choices }: BackupChoices) {
  const { t } = useI18n();
  const form = useNewForm();
  const [token, setToken] = useState<string | null>(null);
  const close = () => {
    setToken(null);
    form.close();
  };
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={form.show}>
        <Plus size={16} /> {t("bk.new")}
      </button>
      <Sheet wide open={form.open} onClose={close} title={t("bk.new")}>
        {token ? <TokenGuide token={token} origin={origin} /> : <BackupForm {...choices} job={null} onDone={close} onToken={setToken} />}
      </Sheet>
    </>
  );
}

export function BackupActions({ job, origin, ...choices }: BackupChoices & { job: Stored }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [view, setView] = useState<"edit" | "test" | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [minutes, setMinutes] = useState("");
  const close = () => {
    setView(null);
    setToken(null);
  };
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setView("test")}>
        {t("bk.recordTest")}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void run<{ token: string }>(`/api/backups/${job.id}/token`, { method: "POST" }, { then: (data) => setToken(data.token) })} disabled={pending}>
        {t("bk.newToken")}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setView("edit")}>
        <Pencil size={14} /> {t("common.edit")}
      </button>
      {error && view === null ? <span role="alert" className="text-[13px] text-danger">{error}</span> : null}
      <Sheet wide={view === "edit" || token !== null} open={view !== null || token !== null} onClose={close} title={job.name}>
        {token ? (
          <TokenGuide token={token} origin={origin} />
        ) : view === "edit" ? (
          <BackupForm {...choices} job={job} onDone={close} onToken={setToken} />
        ) : (
          <SheetForm pending={pending} error={error} submit={t("common.save")} onSubmit={() => void run(`/api/backups/${job.id}/restore-test`, { method: "POST", body: { minutes: Number(minutes) } }, { toast: t("common.saved"), then: close })}>
            <p className="text-[14px] text-muted">{t("bk.recordTestHint")}</p>
            <Field label={t("bk.restoreMinutes")}>
              <input type="number" required min={1} autoFocus className="input" value={minutes} onChange={(event) => setMinutes(event.target.value)} />
            </Field>
          </SheetForm>
        )}
      </Sheet>
    </>
  );
}
