"use client";

import { useState } from "react";
import { Plus, Send } from "lucide-react";
import { ActionButton, CheckField, Field, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { CodeBlock, SecretOnce } from "@/components/secret";
import { Time } from "@/components/time";
import { EmptyState, Panel, PanelHeader } from "@/components/ui";
import type { Webhook } from "@/db/schema";
import { cn } from "@/lib/utils";

type Hook = Omit<Webhook, "secret">;

const VERIFY = `expected = "sha256=" + hmac_sha256(secret, raw_body).hex()
if not constant_time_equal(expected, headers["x-opscraft-signature"]):
    reject()

# x-opscraft-event     incident.created, alert.firing, ...
# x-opscraft-delivery  unique id, use it to drop repeated deliveries`;

function HookForm({ hook, events, onDone }: { hook: Hook | null; events: string[]; onDone: () => void }) {
  const { t } = useI18n();
  const { run, pending, error, setError } = useAction();
  const [secret, setSecret] = useState<string | null>(null);
  const [form, setForm] = useState({ name: hook?.name ?? "", url: hook?.url ?? "", events: hook?.events ?? ["incident.created", "incident.resolved"], active: hook?.active ?? true });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  if (secret) {
    return (
      <div className="space-y-4 p-5">
        <SecretOnce label={t("wh.secret")} value={secret} />
        <p className="text-[15px]">{t("wh.verifyHint")}</p>
        <CodeBlock>{VERIFY}</CodeBlock>
        <button type="button" className="btn btn-primary" onClick={onDone}>
          {t("common.close")}
        </button>
      </div>
    );
  }

  const save = () => {
    if (form.events.length === 0) {
      setError(t("wh.pickEvent"));
      return;
    }
    if (hook) void run("/api/webhooks", { method: "PUT", body: { id: hook.id, ...form } }, { toast: t("common.saved"), then: onDone });
    else void run<{ webhook: { secret: string } }>("/api/webhooks", { method: "POST", body: form }, { then: (data) => setSecret(data.webhook.secret) });
  };

  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t(hook ? "common.save" : "wh.create")}
      onSubmit={save}
      extra={
        hook ? (
          <ActionButton url={`/api/webhooks/${hook.id}`} method="DELETE" confirm={t("common.deleteAsk")} then={onDone}>
            {t("common.delete")}
          </ActionButton>
        ) : null
      }
    >
      <Field label={t("common.name")}>
        <input autoFocus={!hook} required minLength={2} maxLength={80} className="input" value={form.name} onChange={(event) => set({ name: event.target.value })} />
      </Field>
      <Field label={t("wh.url")}>
        <input required type="url" maxLength={500} className="input" placeholder="https://" value={form.url} onChange={(event) => set({ url: event.target.value })} />
      </Field>
      <fieldset className="space-y-2.5">
        <legend className="label mb-2">{t("wh.events")}</legend>
        {events.map((name) => (
          <CheckField key={name} label={t(`wh.event.${name}`)} checked={form.events.includes(name)} onChange={(checked) => set({ events: checked ? [...form.events, name] : form.events.filter((other) => other !== name) })} />
        ))}
      </fieldset>
      <CheckField label={t("wh.active")} checked={form.active} onChange={(active) => set({ active })} />
      {hook ? (
        <details className="border-t border-line pt-3">
          <summary className="label cursor-pointer">{t("wh.verify")}</summary>
          <div className="mt-3">
            <CodeBlock>{VERIFY}</CodeBlock>
          </div>
        </details>
      ) : null}
    </SheetForm>
  );
}

export function WebhookManager({ hooks, events }: { hooks: Hook[]; events: string[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<Hook | "new" | null>(null);
  return (
    <Panel as="section">
      <PanelHeader
        title={t("int.tab.webhooks")}
        subtitle={t("wh.hint")}
        action={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen("new")}>
            <Plus size={15} /> {t("wh.new")}
          </button>
        }
      />
      {hooks.length === 0 ? <EmptyState title={t("wh.none")} description={t("wh.noneHint")} /> : null}
      <ul className="divide-y divide-line">
        {hooks.map((hook) => (
          <li key={hook.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-[15.5px] font-medium">
                {hook.name}
                {hook.active ? null : <span className="ml-2 text-[13px] font-normal text-muted">{t("common.off")}</span>}
              </p>
              <p className="truncate text-[13.5px] text-muted">{hook.url}</p>
              <p className="text-[13.5px] text-muted">{hook.events.map((name) => t(`wh.event.${name}`)).join(", ")}</p>
            </div>
            <p className={cn("text-[14px]", hook.lastError ? "text-danger" : "text-muted")}>
              {hook.lastDeliveryAt ? (
                <>
                  {hook.lastError ? t("wh.failed", { reason: hook.lastError }) : t("wh.delivered")}, <Time value={hook.lastDeliveryAt} style="relative" />
                </>
              ) : (
                t("wh.never")
              )}
            </p>
            <span className="flex gap-1.5">
              <ActionButton url={`/api/webhooks/${hook.id}`} toast={t("wh.tested")}>
                <Send size={14} /> {t("wh.test")}
              </ActionButton>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(hook)}>
                {t("common.edit")}
              </button>
            </span>
          </li>
        ))}
      </ul>
      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open === "new" || open === null ? t("wh.new") : open.name}>
        {open ? <HookForm key={open === "new" ? "new" : open.id} hook={open === "new" ? null : open} events={events} onDone={() => setOpen(null)} /> : null}
      </Sheet>
    </Panel>
  );
}
