"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Link2,
  Loader2,
  Plug,
  RefreshCw,
  Save,
  Send,
  Terminal,
  Webhook as WebhookIcon,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

type BotState = {
  configured: boolean;
  bot: { id: number; username: string; first_name: string } | null;
  botError?: string | null;
  webhook: { url: string; pending_update_count: number; last_error_message?: string } | null;
  webhookError?: string | null;
  audience: number;
  polling: boolean;
  defaultChatId?: string;
  flags?: {
    alertOnDeclare: boolean;
    alertOnResolve: boolean;
    alertOnReminders: boolean;
    alertOnOncall: boolean;
    alertOnEscalation: boolean;
  };
  slaSev1Minutes?: number;
};

export function TelegramSetup() {
  const { t } = useI18n();
  const router = useRouter();

  const [state, setState] = useState<BotState | null>(null);
  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [flags, setFlags] = useState({
    alertOnDeclare: true,
    alertOnResolve: true,
    alertOnReminders: true,
    alertOnOncall: true,
    alertOnEscalation: true,
  });
  const [slaSev1Minutes, setSlaSev1Minutes] = useState(30);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const refresh = useCallback(async () => {
    setPending("refresh");
    const result = await api<BotState>("/api/telegram");
    setPending(null);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setState(result.data);
    setChatId(result.data.defaultChatId ?? "");
    if (result.data.flags) setFlags(result.data.flags);
    if (result.data.slaSev1Minutes !== undefined) setSlaSev1Minutes(result.data.slaSev1Minutes);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
    void refresh();
  }, [refresh]);

  const save = async () => {
    setPending("save");
    setMessage(null);
    const result = await api("/api/settings", {
      method: "PATCH",
      body: {
        slaSev1Minutes,
        telegram: {
          ...(token ? { botToken: token } : {}),
          defaultChatId: chatId,
          ...flags,
        },
      },
    });
    setPending(null);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setToken("");
    setMessage({ tone: "ok", text: t("rbac.saved") });
    await refresh();
    router.refresh();
  };

  const action = async (name: string, body?: Record<string, unknown>) => {
    setPending(name);
    setMessage(null);
    const result = await api<Record<string, unknown>>("/api/telegram", {
      method: "POST",
      body: { action: name, ...body },
    });
    setPending(null);
    if (!result.ok) {
      setMessage({ tone: "error", text: String(result.error) });
      return;
    }
    if (name === "set-webhook" && typeof result.data.secret === "string") {
      setMessage({ tone: "ok", text: `Webhook o'rnatildi · secret: ${result.data.secret}` });
    } else {
      setMessage({ tone: "ok", text: t("rbac.saved") });
    }
    await refresh();
    router.refresh();
  };

  const flagList = [
    { key: "alertOnDeclare", labelKey: "int.alertOnDeclare" },
    { key: "alertOnResolve", labelKey: "int.alertOnResolve" },
    { key: "alertOnReminders", labelKey: "int.alertOnReminders" },
    { key: "alertOnOncall", labelKey: "int.alertOnOncallLabel" },
    { key: "alertOnEscalation", labelKey: "int.alertOnEscalation" },
  ] as const;

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg ring-1",
            state?.configured
              ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
              : "bg-amber-400/15 text-amber-300 ring-amber-400/30",
          )}
        >
          <Send size={15} />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold">{t("int.telegram")}</p>
          <p className="mt-0.5 text-[12px] text-faint">{t("int.telegramDesc")}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {state?.bot ? (
            <span className="chip bg-accent/15 text-accent ring-1 ring-accent/30">
              @{state.bot.username}
            </span>
          ) : null}
          <button onClick={refresh} className="btn btn-ghost btn-sm" aria-label="Refresh">
            {pending === "refresh" ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <RefreshCw size={13} />
            )}
          </button>
        </div>
      </div>

      <div className="space-y-5 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label mb-2 block">{t("int.botToken")}</span>
            <input
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="input font-mono text-[12.5px]"
              placeholder={state?.configured ? "•••••••••••••••• (saqlangan)" : "123456:ABC-DEF..."}
              type="password"
              autoComplete="off"
            />
          </label>
          <label>
            <span className="label mb-2 block">{t("int.defaultChat")}</span>
            <input
              value={chatId}
              onChange={(e) => setChatId(e.target.value)}
              className="input font-mono text-[12.5px]"
              placeholder="-1001234567890"
            />
          </label>
          <label>
            <span className="label mb-2 block">{t("int.slaThreshold")}</span>
            <input
              type="number"
              min={5}
              max={240}
              value={slaSev1Minutes}
              onChange={(e) => setSlaSev1Minutes(Number(e.target.value))}
              className="input font-mono text-[12.5px]"
            />
          </label>
        </div>

        <div>
          <span className="label mb-2 block">{t("int.events")}</span>
          <div className="grid gap-2 sm:grid-cols-2">
            {flagList.map((flag) => (
              <button
                key={flag.key}
                type="button"
                onClick={() => setFlags({ ...flags, [flag.key]: !flags[flag.key] })}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-[13px] transition",
                  flags[flag.key]
                    ? "border-accent/40 bg-accent/10 text-ink"
                    : "border-line text-faint hover:border-line-strong",
                )}
              >
                <span
                  className={cn(
                    "size-2 rounded-full",
                    flags[flag.key] ? "bg-accent" : "bg-line-strong",
                  )}
                />
                <span className="flex-1">{t(flag.labelKey)}</span>
                {flags[flag.key] ? <Check size={13} className="text-accent" /> : null}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={save} disabled={pending !== null} className="btn btn-primary btn-sm">
            {pending === "save" ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            {t("common.save")}
          </button>
          <button
            onClick={() => action("test")}
            disabled={pending !== null || !state?.configured}
            className="btn btn-ghost btn-sm"
          >
            {pending === "test" ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            {t("int.sendTest")}
          </button>
          <button
            onClick={() => action("set-commands")}
            disabled={pending !== null || !state?.configured}
            className="btn btn-ghost btn-sm"
          >
            {pending === "set-commands" ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Terminal size={13} />
            )}
            {t("int.setCommands")}
          </button>
          <button
            onClick={() => action("toggle-polling")}
            disabled={pending !== null}
            className="btn btn-ghost btn-sm"
          >
            {pending === "toggle-polling" ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Plug size={13} />
            )}
            {t("int.polling")}: {state?.polling ? "ON" : "OFF"}
          </button>
        </div>

        {/* diagnostics */}
        {state ? (
          <div className="grid gap-3 rounded-2xl border border-line bg-canvas-2/60 p-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="label">{t("int.botStatus")}</p>
              {state.configured ? (
                state.bot ? (
                  <p className="font-mono text-[12px] text-emerald-300">
                    ✓ @{state.bot.username} · id {state.bot.id}
                  </p>
                ) : (
                  <p className="flex items-start gap-1.5 font-mono text-[12px] text-rose-300">
                    <AlertCircle size={12} className="mt-0.5" /> {state.botError ?? "getMe failed"}
                  </p>
                )
              ) : (
                <p className="font-mono text-[12px] text-faint">{t("int.notConfigured")}</p>
              )}
              <p className="font-mono text-[11px] text-faint">
                {t("int.linkedUsers")}: {state.audience}
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="label">Webhook</p>
              {state.webhook?.url ? (
                <>
                  <p className="truncate font-mono text-[11.5px] text-emerald-300">
                    ✓ {state.webhook.url}
                  </p>
                  <p className="font-mono text-[11px] text-faint">
                    pending: {state.webhook.pending_update_count}
                  </p>
                  {state.webhook.last_error_message ? (
                    <p className="font-mono text-[11px] text-amber-300">
                      ⚠ {state.webhook.last_error_message}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="font-mono text-[11.5px] text-faint">{t("int.webhookOff")}</p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="skeleton h-14 w-full" />
          </div>
        )}

        {/* webhook controls */}
        <div className="space-y-3 rounded-2xl border border-line bg-canvas-2/60 p-4">
          <p className="label flex items-center gap-2">
            <WebhookIcon size={12} /> {t("int.webhookSection")}
          </p>
          <p className="text-[12px] leading-relaxed text-muted">{t("int.webhookDesc")}</p>
          <div className="flex flex-wrap gap-2">
            <input
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              className="input min-w-[240px] flex-1 py-2 font-mono text-[12px]"
              placeholder="https://ops.yourdomain.io"
            />
            <button
              onClick={() => action("set-webhook", { url: webhookUrl })}
              disabled={pending !== null || !webhookUrl.startsWith("http")}
              className="btn btn-ghost btn-sm"
            >
              {pending === "set-webhook" ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Link2 size={13} />
              )}
              {t("int.setWebhook")}
            </button>
            <button
              onClick={() => action("delete-webhook")}
              disabled={pending !== null}
              className="btn btn-ghost btn-sm"
            >
              {t("int.deleteWebhook")}
            </button>
          </div>
        </div>

        {message ? (
          <p
            className={cn(
              "rounded-xl px-3.5 py-2.5 font-mono text-[12px] break-all",
              message.tone === "ok"
                ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border border-rose-500/30 bg-rose-500/10 text-rose-200",
            )}
          >
            {message.text}
          </p>
        ) : null}

        <div className="rounded-2xl border border-line bg-canvas-2/60 p-4">
          <p className="label mb-2">{t("int.howTo")}</p>
          <ol className="space-y-2 text-[12.5px] leading-relaxed text-muted">
            <li>
              1. Telegramda <span className="text-accent">@BotFather</span> →{" "}
              <code className="font-mono">/newbot</code> → tokenni oling.
            </li>
            <li>
              2. Token va standart chat ID&apos;ni yuqorida saqlang (chat ID:{" "}
              <span className="text-accent">@userinfobot</span> yoki kanalga bot qo&apos;shib{" "}
              <code className="font-mono">-100…</code>).
            </li>
            <li>
              3. Har bir a&apos;zo o&apos;zi bog&apos;lanadi: <b>Profil → Telegram → {t("int.connectBot")}</b> va
              botga <code className="font-mono">/start KOD</code> yuboradi.
            </li>
            <li>
              4. Public URL bo&apos;lsa webhook, bo&apos;lmasa <b>polling (ON)</b> ishlatiladi — ikkisi ham
              qo&apos;llanadi.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
