"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BellOff, BellRing, Check, Copy, Link2, Loader2, Send, Unlink } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

type Status = { linked: boolean; chatId: string | null; enabled: boolean };

export function ProfileTelegram() {
  const { t } = useI18n();
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [pairing, setPairing] = useState<{ code: string; expiresAt: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const load = async () => {
    const result = await api<Status>("/api/profile/telegram");
    if (result.ok) setStatus(result.data);
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
    void load();
  }, []);

  const act = async (action: string) => {
    setPending(action);
    setMessage(null);
    const result = await api<Record<string, unknown>>("/api/profile/telegram", {
      method: "POST",
      body: { action },
    });
    setPending(null);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    if (action === "pair-code") {
      setPairing({
        code: String(result.data.code ?? ""),
        expiresAt: String(result.data.expiresAt ?? ""),
      });
    } else {
      setPairing(null);
      setMessage({ tone: "ok", text: t("rbac.saved") });
    }
    await load();
    router.refresh();
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg ring-1",
            status?.linked
              ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
              : "bg-amber-400/15 text-amber-300 ring-amber-400/30",
          )}
        >
          <Send size={15} />
        </span>
        <div>
          <p className="text-[15px] font-semibold">Telegram</p>
          <p className="mt-0.5 text-[12px] text-faint">{t("int.telegramDesc")}</p>
        </div>
        <span className="ml-auto">
          {status === null ? (
            <Loader2 size={14} className="animate-spin text-faint" />
          ) : status.linked ? (
            <span className="chip bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
              <span className="size-1.5 rounded-full bg-emerald-400" /> {t("int.linked")}
            </span>
          ) : (
            <span className="chip bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">
              {t("int.notLinked")}
            </span>
          )}
        </span>
      </div>

      <div className="space-y-4 p-5">
        {status?.linked ? (
          <>
            <p className="font-mono text-[12px] text-faint">
              chat id: <span className="text-muted">{status.chatId}</span> ·{" "}
              {status.enabled ? t("int.enabled") : t("int.muted")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => act(status.enabled ? "mute" : "unmute")}
                disabled={pending !== null}
                className={cn("btn btn-sm", status.enabled ? "btn-ghost" : "btn-primary")}
              >
                {pending === "mute" || pending === "unmute" ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : status.enabled ? (
                  <BellOff size={13} />
                ) : (
                  <BellRing size={13} />
                )}
                {status.enabled ? t("int.muteBtn") : t("int.unmuteBtn")}
              </button>
              <button onClick={() => act("test")} disabled={pending !== null} className="btn btn-ghost btn-sm">
                {pending === "test" ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                {t("int.sendTest")}
              </button>
              <button onClick={() => act("unlink")} disabled={pending !== null} className="btn btn-ghost btn-sm text-rose-300">
                {pending === "unlink" ? <Loader2 size={13} className="animate-spin" /> : <Unlink size={13} />}
                {t("int.unlink")}
              </button>
            </div>
          </>
        ) : (
          <>
            {pairing ? (
              <div className="space-y-3 rounded-2xl border border-accent/40 bg-accent/[0.07] p-4">
                <p className="label">{t("int.pairCode")}</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-lg border border-line bg-canvas px-3 py-2.5 font-mono text-[16px] tracking-[0.18em] text-accent">
                    {pairing.code}
                  </code>
                  <button
                    onClick={() => {
                      void navigator.clipboard?.writeText(`/start ${pairing.code}`);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="btn btn-ghost btn-sm"
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    {copied ? t("common.copied") : t("common.copy")}
                  </button>
                </div>
                <p className="text-[12px] leading-relaxed text-muted">{t("int.pairHint")}</p>
                <p className="font-mono text-[11px] text-faint">
                  /start {pairing.code} · {new Date(pairing.expiresAt).toISOString().slice(11, 16)} UTC
                </p>
              </div>
            ) : (
              <p className="text-[12.5px] leading-relaxed text-muted">{t("int.pairDesc")}</p>
            )}

            <button onClick={() => act("pair-code")} disabled={pending !== null} className="btn btn-primary btn-sm">
              {pending === "pair-code" ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Link2 size={13} />
              )}
              {t("int.connectBot")}
            </button>
          </>
        )}

        {message ? (
          <p
            className={cn(
              "rounded-xl px-3.5 py-2.5 text-[12px]",
              message.tone === "ok"
                ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border border-rose-500/30 bg-rose-500/10 text-rose-200",
            )}
          >
            {message.text}
          </p>
        ) : null}
      </div>
    </div>
  );
}
