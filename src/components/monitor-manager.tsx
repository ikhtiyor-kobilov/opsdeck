"use client";

import { useState } from "react";
import { Pause, Pencil, Play, Plus, RefreshCw } from "lucide-react";
import { ActionButton, CheckField, Field, IdSelect, Sheet, SheetForm, useAction, useToast } from "@/components/form";
import { useNewForm } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { RedirectingDelete } from "@/components/redirecting-delete";
import { CodeBlock, SecretOnce } from "@/components/secret";
import { changedFields } from "@/lib/client";
import { DEFAULT_CERT_WARN_DAYS, DNS_TYPES, type DnsType, type MonitorConfig } from "@/lib/ops/monitor-rules";
import { localizeDetail } from "@/lib/record-texts";
import { MONITOR_KINDS, SEVERITIES, type MonitorKind } from "@/lib/ops/options";

type Named = { id: number; name: string };
export type MonitorChoices = { services: Named[]; assets: Named[] };
type Stored = { id: number; name: string; kind: MonitorKind; target: string; config: MonitorConfig; serviceId: number | null; assetId: number | null; severity: (typeof SEVERITIES)[number]; intervalSeconds: number; timeoutMs: number; failuresToAlert: number; active: boolean };

const PLACEHOLDER: Record<MonitorKind, string> = { http: "https://example.com/health", tcp: "db-1.internal:5432", tls: "example.com:443", dns: "example.com", heartbeat: "" };
const INTERVALS = [15, 30, 60, 300, 900, 3600];
const PERIODS = [300, 900, 3600, 21_600, 43_200, 86_400, 604_800, 2_592_000];

function useDuration() {
  const { t } = useI18n();
  return (seconds: number) => (seconds < 60 ? t("time.seconds", { count: seconds }) : seconds < 3600 ? t("time.minutes", { count: seconds / 60 }) : seconds < 86_400 ? t("time.hours", { count: seconds / 3600 }) : t("time.days", { count: seconds / 86_400 }));
}

function PingAddress({ url }: { url: string }) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <SecretOnce label={t("mon.pingUrl")} value={url} />
      <p className="text-[14px] text-muted">{t("mon.pingHint")}</p>
      <CodeBlock>{`0 3 * * * /opt/scripts/nightly.sh \\\n  && curl -fsS -m 10 --retry 3 ${url} \\\n  || curl -fsS -m 10 --retry 3 "${url}?status=fail"`}</CodeBlock>
    </div>
  );
}

function MonitorForm({ monitor, services, assets, onDone, onSecret }: MonitorChoices & { monitor: Stored | null; onDone: () => void; onSecret: (url: string) => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const duration = useDuration();
  const [form, setForm] = useState(() => ({
    name: monitor?.name ?? "",
    kind: monitor?.kind ?? ("http" as MonitorKind),
    target: monitor?.target ?? "",
    config: monitor?.config ?? ({} as MonitorConfig),
    serviceId: monitor?.serviceId ?? null,
    assetId: monitor?.assetId ?? null,
    severity: monitor?.severity ?? ("critical" as const),
    intervalSeconds: monitor?.intervalSeconds ?? 60,
    timeoutMs: monitor?.timeoutMs ?? 10_000,
    failuresToAlert: monitor?.failuresToAlert ?? 3,
  }));
  const [opened] = useState(form);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const config = (patch: MonitorConfig) => set({ config: { ...form.config, ...patch } });
  const heartbeat = form.kind === "heartbeat";
  const secure = form.kind === "tls" || (form.kind === "http" && /^https:/i.test(form.target));
  const choices = heartbeat ? PERIODS : INTERVALS;
  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t("common.save")}
      onSubmit={() =>
        void run<{ pingUrl?: string | null }>(monitor ? `/api/monitors/${monitor.id}` : "/api/monitors", { method: monitor ? "PATCH" : "POST", body: monitor ? changedFields(form, opened) : form }, { toast: t("common.saved"), then: ({ pingUrl }) => (pingUrl ? onSecret(pingUrl) : onDone()) })
      }
    >
      {monitor ? null : (
        <fieldset>
          <legend className="label mb-1.5">{t("mon.kind")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {MONITOR_KINDS.map((kind) => (
              <label key={kind} className={form.kind === kind ? "choice is-on" : "choice"}>
                <input type="radio" name="kind" className="sr-only" checked={form.kind === kind} onChange={() => set({ kind, config: {}, intervalSeconds: kind === "heartbeat" ? 86_400 : 60 })} />
                <span className="text-[14px] font-semibold">{t(`mon.kind.${kind}`)}</span>
                <span className="text-[13px] text-muted">{t(`mon.kind.${kind}.hint`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Field label={t("common.name")}>
        <input required minLength={2} maxLength={100} className="input" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      {heartbeat ? null : (
        <Field label={t("mon.target")}>
          <input required maxLength={500} spellCheck={false} className="input figure" placeholder={PLACEHOLDER[form.kind]} value={form.target} onChange={(event) => set({ target: event.target.value })} />
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.service")} hint={t("mon.serviceHint")}>
          <IdSelect value={form.serviceId} onChange={(serviceId) => set({ serviceId })} options={services.map((row) => ({ value: row.id, label: row.name }))} />
        </Field>
        <Field label={t("mon.asset")}>
          <IdSelect value={form.assetId} onChange={(assetId) => set({ assetId })} options={assets.map((row) => ({ value: row.id, label: row.name }))} />
        </Field>
        <Field label={t(heartbeat ? "mon.period" : "mon.interval")}>
          <select className="input" value={form.intervalSeconds} onChange={(event) => set({ intervalSeconds: Number(event.target.value) })}>
            {[...new Set([...choices, form.intervalSeconds])].sort((a, b) => a - b).map((value) => (
              <option key={value} value={value}>
                {duration(value)}
              </option>
            ))}
          </select>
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
        {heartbeat ? (
          <Field label={t("mon.grace")} hint={t("mon.graceHint")}>
            <input type="number" min={0} max={10_080} className="input" value={Math.round((form.config.graceSeconds ?? 300) / 60)} onChange={(event) => config({ graceSeconds: Number(event.target.value) * 60 })} />
          </Field>
        ) : (
          <>
            <Field label={t("mon.failures")} hint={t("mon.failuresHint", { time: duration(form.failuresToAlert * form.intervalSeconds) })}>
              <input type="number" required min={1} max={20} className="input" value={form.failuresToAlert} onChange={(event) => set({ failuresToAlert: Number(event.target.value) })} />
            </Field>
            <Field label={t("mon.timeout")}>
              <input type="number" required min={1} max={30} className="input" value={form.timeoutMs / 1000} onChange={(event) => set({ timeoutMs: Number(event.target.value) * 1000 })} />
            </Field>
          </>
        )}
      </div>
      {form.kind === "http" ? (
        <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <Field label={t("mon.expectStatus")} hint={t("mon.expectStatusHint")}>
            <input maxLength={60} placeholder="200-399" className="input figure" value={form.config.expectStatus ?? ""} onChange={(event) => config({ expectStatus: event.target.value })} />
          </Field>
          <Field label={t("mon.keyword")} hint={t("mon.keywordHint")}>
            <input maxLength={200} className="input" value={form.config.keyword ?? ""} onChange={(event) => config({ keyword: event.target.value })} />
          </Field>
          <CheckField label={t("mon.keywordAbsent")} disabled={!form.config.keyword} checked={form.config.keywordAbsent ?? false} onChange={(keywordAbsent) => config({ keywordAbsent })} />
          <CheckField label={t("mon.followRedirects")} checked={form.config.followRedirects ?? true} onChange={(followRedirects) => config({ followRedirects })} />
        </div>
      ) : null}
      {secure ? (
        <div className="grid items-start gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <Field label={t("mon.certWarn")}>
            <input type="number" min={1} max={180} className="input" value={form.config.certWarnDays ?? DEFAULT_CERT_WARN_DAYS} onChange={(event) => config({ certWarnDays: Number(event.target.value) })} />
          </Field>
          <CheckField label={t("mon.verifyTls")} hint={t("mon.verifyTlsHint")} checked={form.config.verifyTls ?? true} onChange={(verifyTls) => config({ verifyTls })} />
        </div>
      ) : null}
      {form.kind === "dns" ? (
        <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <Field label={t("mon.dnsType")}>
            <select className="input" value={form.config.dnsType ?? "A"} onChange={(event) => config({ dnsType: event.target.value as DnsType })}>
              {DNS_TYPES.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </Field>
          <Field label={t("mon.dnsExpect")} hint={t("mon.dnsExpectHint")}>
            <input maxLength={250} className="input figure" value={form.config.dnsExpect ?? ""} onChange={(event) => config({ dnsExpect: event.target.value })} />
          </Field>
        </div>
      ) : null}
    </SheetForm>
  );
}

export function NewMonitor(choices: MonitorChoices) {
  const { t } = useI18n();
  const form = useNewForm();
  const [secret, setSecret] = useState<string | null>(null);
  const close = () => {
    setSecret(null);
    form.close();
  };
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={form.show}>
        <Plus size={16} /> {t("mon.new")}
      </button>
      <Sheet wide open={form.open} onClose={close} title={t("mon.new")}>
        {secret ? (
          <div className="p-5">
            <PingAddress url={secret} />
          </div>
        ) : (
          <MonitorForm {...choices} monitor={null} onDone={close} onSecret={setSecret} />
        )}
      </Sheet>
    </>
  );
}

export function MonitorActions({ monitor, canManage, canCheck, ...choices }: MonitorChoices & { monitor: Stored; canManage: boolean; canCheck: boolean }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const check = () => void run<{ result: { ok: boolean; detail: string | null } }>(`/api/monitors/${monitor.id}/check`, { method: "POST" }, { then: ({ result }) => toast(result.ok ? t("mon.checkOk") : `${t("mon.checkFailed")}: ${localizeDetail(result.detail ?? "", locale, t)}`) });
  return (
    <>
      {error ? <span role="alert" className="text-[13px] text-danger">{error}</span> : null}
      {canCheck && monitor.active && monitor.kind !== "heartbeat" ? (
        <button type="button" disabled={pending} className="btn btn-ghost" onClick={check}>
          <RefreshCw size={15} className={pending ? "animate-spin" : undefined} /> {t("mon.checkNow")}
        </button>
      ) : null}
      {canManage ? (
        <>
          <ActionButton className="btn btn-ghost" url={`/api/monitors/${monitor.id}`} method="PATCH" body={{ active: !monitor.active }} toast={t("common.saved")}>
            {monitor.active ? <Pause size={15} /> : <Play size={15} />} {t(monitor.active ? "mon.pause" : "mon.resume")}
          </ActionButton>
          {monitor.kind === "heartbeat" ? (
            <button type="button" disabled={pending} className="btn btn-ghost" onClick={() => void run<{ pingUrl: string }>(`/api/monitors/${monitor.id}/token`, { method: "POST" }, { then: ({ pingUrl }) => setSecret(pingUrl) })}>
              {t("mon.newAddress")}
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
            <Pencil size={15} /> {t("common.edit")}
          </button>
          <RedirectingDelete url={`/api/monitors/${monitor.id}`} to="/monitors" />
          <Sheet wide open={open} onClose={() => setOpen(false)} title={monitor.name}>
            <MonitorForm {...choices} monitor={monitor} onDone={() => setOpen(false)} onSecret={setSecret} />
          </Sheet>
          <Sheet open={secret !== null} onClose={() => setSecret(null)} title={monitor.name}>
            <div className="p-5">{secret ? <PingAddress url={secret} /> : null}</div>
          </Sheet>
        </>
      ) : null}
    </>
  );
}
