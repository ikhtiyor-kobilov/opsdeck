"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionButton, CheckField, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { CodeBlock, SecretOnce } from "@/components/secret";
import { Time } from "@/components/time";
import { EmptyState, Panel, PanelHeader } from "@/components/ui";
import { INTEGRATION_KINDS } from "@/lib/ops/options";
import type { listAlertSources } from "@/lib/ops/queries";
import { SEVERITY_ORDER } from "@/lib/utils";

type Source = Awaited<ReturnType<typeof listAlertSources>>[number];
type Kind = (typeof INTEGRATION_KINDS)[number];
type Service = { id: number; name: string };

/** What to paste into the monitoring system on the other side. */
function setupFor(kind: string, endpoint: string, token: string): string {
  if (kind === "alertmanager")
    return `# alertmanager.yml
route:
  receiver: opsdeck
receivers:
  - name: opsdeck
    webhook_configs:
      - url: ${endpoint}
        send_resolved: true
        http_config:
          authorization:
            credentials: ${token}`;
  if (kind === "grafana")
    return `Alerting > Contact points > New > Webhook
URL:                          ${endpoint}
HTTP method:                  POST
Authorization header scheme:  Bearer
Authorization credentials:    ${token}`;
  if (kind === "zabbix")
    return `// Alerts > Media types > Create > Webhook
// Parameters: event_id={EVENT.ID}  event_name={EVENT.NAME}  event_value={EVENT.VALUE}
//             severity={EVENT.SEVERITY}  host={HOST.NAME}  host_ip={HOST.IP}  message={ALERT.MESSAGE}
var request = new HttpRequest();
request.addHeader('Content-Type: application/json');
request.addHeader('Authorization: Bearer ${token}');
var response = request.post('${endpoint}', value);
if (request.getStatus() >= 300) throw 'OpsDeckBook: ' + request.getStatus() + ' ' + response;
return 'OK';`;
  return `curl -X POST ${endpoint} \\
  -H "Authorization: Bearer ${token}" \\
  -H "Content-Type: application/json" \\
  -d '{"key":"disk-db-1","title":"Disk 92% full on db-1","severity":"critical","status":"firing","service":"PostgreSQL"}'`;
}

function SourceForm({ source, services, endpoint, onDone }: { source: Source | null; services: Service[]; endpoint: string; onDone: () => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [token, setToken] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: source?.name ?? "",
    kind: (source?.kind ?? "alertmanager") as Kind,
    serviceId: source?.serviceId ?? null,
    autoIncident: source?.autoIncident ?? false,
    autoIncidentSeverity: source?.autoIncidentSeverity ?? "sev2",
    active: source?.active ?? true,
  });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  if (token) {
    return (
      <div className="space-y-4 p-5">
        <SecretOnce label={t("src.token")} value={token} />
        <p className="text-[15px]">{t("src.setup")}</p>
        <CodeBlock>{setupFor(form.kind, endpoint, token)}</CodeBlock>
        <p className="text-[14px] text-muted">{t("src.setupHint")}</p>
        <button type="button" className="btn btn-primary" onClick={onDone}>
          {t("common.close")}
        </button>
      </div>
    );
  }

  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t(source ? "common.save" : "src.create")}
      onSubmit={() =>
        void run<{ token?: string }>(source ? `/api/alert-integrations/${source.id}` : "/api/alert-integrations", { method: source ? "PATCH" : "POST", body: form }, { toast: source ? t("common.saved") : undefined, then: (data) => (data.token ? setToken(data.token) : onDone()) })
      }
      extra={
        source ? (
          <ActionButton url={`/api/alert-integrations/${source.id}`} method="DELETE" confirm={t("src.deleteAsk")} then={onDone}>
            {t("common.delete")}
          </ActionButton>
        ) : null
      }
    >
      <Field label={t("common.name")}>
        <input autoFocus={!source} required minLength={2} maxLength={80} className="input" placeholder="Prometheus" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <Field label={t("src.kind")}>
        <select className="input" value={form.kind} onChange={(event) => set({ kind: event.target.value as Kind })}>
          {INTEGRATION_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(`src.kind.${kind}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("common.service")} hint={t("src.serviceHint")}>
        <IdSelect value={form.serviceId} onChange={(serviceId) => set({ serviceId })} options={services.map((service) => ({ value: service.id, label: service.name }))} />
      </Field>
      <CheckField label={t("src.autoIncident")} hint={t("src.autoIncidentHint")} checked={form.autoIncident} onChange={(autoIncident) => set({ autoIncident })} />
      {form.autoIncident ? (
        <Field label={t("src.incidentSeverity")}>
          <select className="input" value={form.autoIncidentSeverity} onChange={(event) => set({ autoIncidentSeverity: event.target.value as typeof form.autoIncidentSeverity })}>
            {SEVERITY_ORDER.map((value) => (
              <option key={value} value={value}>
                {value.toUpperCase()}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <CheckField label={t("src.active")} hint={t("src.activeHint")} checked={form.active} onChange={(active) => set({ active })} />
      {source ? (
        <details className="border-t border-line pt-3">
          <summary className="label cursor-pointer">{t("src.setup")}</summary>
          <div className="mt-3 space-y-2">
            <CodeBlock>{setupFor(form.kind, endpoint, `${source.tokenPrefix}…`)}</CodeBlock>
            <p className="text-[13.5px] text-muted">{t("src.lostToken")}</p>
          </div>
        </details>
      ) : null}
    </SheetForm>
  );
}

export function AlertSources({ sources, services, endpoint }: { sources: Source[]; services: Service[]; endpoint: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<Source | "new" | null>(null);
  return (
    <Panel as="section">
      <PanelHeader
        title={t("int.tab.sources")}
        subtitle={t("src.hint")}
        action={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen("new")}>
            <Plus size={15} /> {t("src.new")}
          </button>
        }
      />
      {sources.length === 0 ? <EmptyState title={t("src.none")} description={t("src.noneHint")} /> : null}
      <ul className="divide-y divide-line">
        {sources.map((source) => (
          <li key={source.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
            <div className="min-w-0 flex-1 basis-52">
              <p className="text-[15.5px] font-medium">
                {source.name}
                {source.active ? null : <span className="ml-2 text-[13px] font-normal text-muted">{t("common.off")}</span>}
              </p>
              <p className="text-[13.5px] text-muted">
                {t(`src.kind.${source.kind}`)}, <span className="font-mono">{source.tokenPrefix}…</span>
              </p>
            </div>
            <p className="text-[14px] text-muted">
              {source.lastReceivedAt ? (
                <>
                  {t("src.received", { count: source.receivedCount })}, <Time value={source.lastReceivedAt} style="relative" />
                </>
              ) : (
                t("src.nothingYet")
              )}
            </p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(source)}>
              {t("common.edit")}
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open === "new" || open === null ? t("src.new") : open.name}>
        {open ? <SourceForm key={open === "new" ? "new" : open.id} source={open === "new" ? null : open} services={services} endpoint={endpoint} onDone={() => setOpen(null)} /> : null}
      </Sheet>
    </Panel>
  );
}
