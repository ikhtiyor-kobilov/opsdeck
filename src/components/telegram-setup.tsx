"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { ActionButton, CheckField, ErrorNote, Field, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Panel, PanelHeader } from "@/components/ui";
import { api } from "@/lib/client";

const FLAGS = ["alertOnDeclare", "alertOnResolve", "alertOnEscalation", "alertOnTasks", "alertOnReminders"] as const;

type BotState = {
  configured: boolean;
  bot: { username: string } | null;
  botError?: string | null;
  webhook: { url: string; pending_update_count: number; last_error_message?: string } | null;
  audience: number;
  polling: boolean;
  defaultChatId: string;
  flags: Record<(typeof FLAGS)[number], boolean>;
};

export function TelegramSetup({ publicUrl }: { publicUrl: string }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [state, setState] = useState<BotState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState({ token: "", chatId: "", flags: {} as BotState["flags"] });

  const load = useCallback(
    () =>
      api<BotState>("/api/telegram").then((result) => {
        if (!result.ok) {
          setLoadError(result.error);
          return;
        }
        setLoadError(null);
        setState(result.data);
        setForm({ token: "", chatId: result.data.defaultChatId, flags: result.data.flags });
      }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  if (!state) return <Panel className="p-5">{loadError ? <ErrorNote>{loadError}</ErrorNote> : <div className="skeleton h-40 w-full" />}</Panel>;

  const save = () => void run("/api/settings", { method: "PATCH", body: { telegram: { ...(form.token ? { botToken: form.token } : {}), defaultChatId: form.chatId, ...form.flags } } }, { toast: t("common.saved"), then: () => void load() });
  const webhookOn = Boolean(state.webhook?.url);

  return (
    <div className="space-y-4">
      <Panel as="section">
        <PanelHeader title={t("tgs.bot")} subtitle={state.bot ? `@${state.bot.username}` : t(state.configured ? "tgs.botUnreachable" : "tgs.notConfigured")} />
        <form
          className="space-y-4 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          {state.botError ? <ErrorNote>{state.botError}</ErrorNote> : null}
          {state.configured ? null : (
            <ol className="list-decimal space-y-1 pl-5 text-[14.5px]">
              <li>{t("tgs.step1")}</li>
              <li>{t("tgs.step2")}</li>
              <li>{t("tgs.step3")}</li>
            </ol>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("tgs.token")} hint={state.configured ? t("tgs.tokenKept") : undefined}>
              <input type="password" autoComplete="off" className="input" value={form.token} onChange={(event) => setForm({ ...form, token: event.target.value })} />
            </Field>
            <Field label={t("tgs.chat")} hint={t("tgs.chatHint")}>
              <input className="input" placeholder="-1001234567890" value={form.chatId} onChange={(event) => setForm({ ...form, chatId: event.target.value })} />
            </Field>
          </div>
          <fieldset className="space-y-2.5">
            <legend className="label mb-2">{t("tgs.sendOn")}</legend>
            {FLAGS.map((flag) => (
              <CheckField key={flag} label={t(`tgs.${flag}`)} checked={form.flags[flag]} onChange={(checked) => setForm({ ...form, flags: { ...form.flags, [flag]: checked } })} />
            ))}
          </fieldset>
          <ErrorNote>{error}</ErrorNote>
          <div className="flex flex-wrap items-start gap-2">
            <button type="submit" disabled={pending} className="btn btn-primary">
              {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("common.save")}
            </button>
            {state.configured ? (
              <>
                {state.defaultChatId ? (
                  <ActionButton className="btn btn-ghost" url="/api/telegram" body={{ action: "test" }} toast={t("tgs.testSent")}>
                    <Send size={15} /> {t("tgs.test")}
                  </ActionButton>
                ) : null}
                <ActionButton className="btn btn-ghost" url="/api/settings" method="PATCH" body={{ telegram: { botToken: null } }} confirm={t("tgs.removeAsk")} then={() => void load()}>
                  {t("tgs.remove")}
                </ActionButton>
              </>
            ) : null}
          </div>
        </form>
      </Panel>
      {state.configured ? (
        <Panel as="section">
          <PanelHeader title={t("tgs.delivery")} subtitle={t("tgs.linked", { count: state.audience })} />
          <div className="space-y-3 p-4 text-[14.5px]">
            <p>{webhookOn ? t("tgs.webhookOn", { url: state.webhook!.url }) : t(state.polling ? "tgs.pollingOn" : "tgs.pollingOff")}</p>
            {state.webhook?.last_error_message ? <ErrorNote>{state.webhook.last_error_message}</ErrorNote> : null}
            {webhookOn || !state.polling ? (
              <ActionButton url="/api/telegram" body={{ action: "delete-webhook" }} toast={t("common.saved")} then={() => void load()}>
                {t("tgs.usePolling")}
              </ActionButton>
            ) : publicUrl.startsWith("https://") ? (
              <ActionButton url="/api/telegram" body={{ action: "set-webhook", url: publicUrl }} toast={t("common.saved")} then={() => void load()}>
                {t("tgs.useWebhook")}
              </ActionButton>
            ) : (
              <p className="text-[13.5px] text-muted">{t("tgs.webhookNeedsHttps")}</p>
            )}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
