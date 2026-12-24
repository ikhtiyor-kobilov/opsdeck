"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionButton, CheckField, Field, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { CodeBlock, SecretOnce } from "@/components/secret";
import { Time } from "@/components/time";
import type { listTokens } from "@/lib/ops/queries";

const LIFETIMES = [30, 90, 365] as const;

export function ApiTokens({ tokens, baseUrl }: { tokens: Awaited<ReturnType<typeof listTokens>>; baseUrl: string }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", readOnly: true, expiresInDays: 90 as number | null });
  const close = () => {
    setOpen(false);
    setToken(null);
    setForm({ name: "", readOnly: true, expiresInDays: 90 });
  };
  return (
    <>
      <ul className="divide-y divide-line">
        {tokens.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2.5 text-[14.5px]">
            <span className="flex-1 basis-48">
              <span className="font-medium">{item.name}</span>
              <span className="block text-[13.5px] text-muted">
                <span className="font-mono">{item.prefix}…</span>, {t(item.readOnly ? "tok.readOnly" : "tok.full")}
              </span>
            </span>
            <span className="text-muted">
              {item.lastUsedAt ? (
                <>
                  {t("tok.lastUsed")} <Time value={item.lastUsedAt} style="relative" />
                </>
              ) : (
                t("tok.neverUsed")
              )}
            </span>
            <span className="text-muted">
              {item.expiresAt ? (
                <>
                  {t("tok.expires")} <Time value={item.expiresAt} style="date" />
                </>
              ) : (
                t("tok.noExpiry")
              )}
            </span>
            <ActionButton url={`/api/tokens/${item.id}`} method="DELETE" confirm={t("tok.revokeAsk")}>
              {t("tok.revoke")}
            </ActionButton>
          </li>
        ))}
      </ul>
      <div className="border-t border-line p-4 first:border-0">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
          <Plus size={14} /> {t("tok.new")}
        </button>
      </div>
      <Sheet open={open} onClose={close} title={t("tok.new")}>
        {token ? (
          <div className="space-y-4 p-5">
            <SecretOnce label={t("tok.token")} value={token} />
            <CodeBlock>{`curl -H "Authorization: Bearer ${token}" ${baseUrl}/api/incidents`}</CodeBlock>
            <button type="button" className="btn btn-primary" onClick={close}>
              {t("common.close")}
            </button>
          </div>
        ) : (
          <SheetForm pending={pending} error={error} submit={t("tok.create")} onSubmit={() => void run<{ token: string }>("/api/tokens", { method: "POST", body: form }, { then: (data) => setToken(data.token) })}>
            <Field label={t("common.name")} hint={t("tok.nameHint")}>
              <input autoFocus required minLength={2} maxLength={80} className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </Field>
            <Field label={t("tok.lifetime")}>
              <select className="input" value={form.expiresInDays ?? ""} onChange={(event) => setForm({ ...form, expiresInDays: event.target.value ? Number(event.target.value) : null })}>
                {LIFETIMES.map((days) => (
                  <option key={days} value={days}>
                    {t("rp.days", { count: days })}
                  </option>
                ))}
                <option value="">{t("tok.noExpiry")}</option>
              </select>
            </Field>
            <CheckField label={t("tok.readOnlyLabel")} hint={t("tok.readOnlyHint")} checked={form.readOnly} onChange={(readOnly) => setForm({ ...form, readOnly })} />
          </SheetForm>
        )}
      </Sheet>
    </>
  );
}
