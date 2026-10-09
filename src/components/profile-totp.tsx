"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

type Status = { enabled: boolean; pending: boolean };

function downloadBackupCodes(codes: string[]) {
  const blob = new Blob(
    [`OpsDeckBook recovery codes — generated ${new Date().toISOString()}\n\n${codes.join("\n")}\n`],
    { type: "text/plain" },
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "opsdeckbook-recovery-codes.txt";
  a.click();
  URL.revokeObjectURL(url);
}

export function ProfileTotp() {
  const { t } = useI18n();
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [copied, setCopied] = useState(false);

  const [disablePassword, setDisablePassword] = useState("");
  const [showDisable, setShowDisable] = useState(false);

  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [regenPassword, setRegenPassword] = useState("");
  const [showRegen, setShowRegen] = useState(false);

  const load = async () => {
    const result = await api<Status>("/api/profile/totp");
    if (result.ok) setStatus(result.data);
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
    void load();
  }, []);

  const startSetup = async () => {
    setPending("setup");
    setError(null);
    const result = await api<{ secret: string }>("/api/profile/totp", {
      method: "POST",
      body: { action: "setup" },
    });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSetupSecret(result.data.secret);
  };

  const confirmEnable = async () => {
    setPending("enable");
    setError(null);
    const result = await api<{ backupCodes: string[] }>("/api/profile/totp", {
      method: "POST",
      body: { action: "enable", code: confirmCode },
    });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSetupSecret(null);
    setConfirmCode("");
    setBackupCodes(result.data.backupCodes);
    await load();
    router.refresh();
  };

  const disable = async () => {
    setPending("disable");
    setError(null);
    const result = await api<{ ok: true }>("/api/profile/totp", {
      method: "POST",
      body: { action: "disable", password: disablePassword },
    });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setShowDisable(false);
    setDisablePassword("");
    await load();
    router.refresh();
  };

  const regenerate = async () => {
    setPending("regenerate-backup-codes");
    setError(null);
    const result = await api<{ backupCodes: string[] }>("/api/profile/totp", {
      method: "POST",
      body: { action: "regenerate-backup-codes", password: regenPassword },
    });
    setPending(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setShowRegen(false);
    setRegenPassword("");
    setBackupCodes(result.data.backupCodes);
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg ring-1",
            status?.enabled
              ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
              : "bg-amber-400/15 text-amber-300 ring-amber-400/30",
          )}
        >
          {status?.enabled ? <ShieldCheck size={15} /> : <ShieldOff size={15} />}
        </span>
        <div>
          <p className="text-[15px] font-semibold">{t("pr.totpTitle")}</p>
          <p className="mt-0.5 text-[12px] text-faint">{t("pr.totpDesc")}</p>
        </div>
        <span className="ml-auto">
          {status === null ? (
            <Loader2 size={14} className="animate-spin text-faint" />
          ) : status.enabled ? (
            <span className="chip bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
              <span className="size-1.5 rounded-full bg-emerald-400" /> {t("pr.totpEnabled")}
            </span>
          ) : (
            <span className="chip bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">
              {t("pr.totpDisabled")}
            </span>
          )}
        </span>
      </div>

      <div className="space-y-4 p-5">
        {backupCodes ? (
          <div className="space-y-3 rounded-2xl border border-accent/40 bg-accent/[0.07] p-4">
            <p className="label">{t("pr.totpBackupTitle")}</p>
            <p className="text-[12px] leading-relaxed text-muted">{t("pr.totpBackupDesc")}</p>
            <div className="grid grid-cols-2 gap-2 font-mono text-[12.5px] text-accent">
              {backupCodes.map((c) => (
                <code key={c} className="rounded-lg border border-line bg-canvas px-2.5 py-1.5">
                  {c}
                </code>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => downloadBackupCodes(backupCodes)} className="btn btn-ghost btn-sm">
                <Download size={13} />
                {t("pr.totpBackupDownload")}
              </button>
              <button onClick={() => setBackupCodes(null)} className="btn btn-primary btn-sm">
                {t("pr.totpDone")}
              </button>
            </div>
          </div>
        ) : setupSecret ? (
          <div className="space-y-3 rounded-2xl border border-accent/40 bg-accent/[0.07] p-4">
            <p className="text-[12.5px] leading-relaxed text-muted">{t("pr.totpSetupStep1")}</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded-lg border border-line bg-canvas px-3 py-2.5 font-mono text-[13px] tracking-[0.08em] text-accent">
                {setupSecret}
              </code>
              <button
                onClick={() => {
                  void navigator.clipboard?.writeText(setupSecret);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="btn btn-ghost btn-sm"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? t("common.copied") : t("common.copy")}
              </button>
            </div>
            <p className="text-[12.5px] leading-relaxed text-muted">{t("pr.totpSetupStep2")}</p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={confirmCode}
                onChange={(e) => setConfirmCode(e.target.value)}
                className="input flex-1 font-mono tracking-[0.2em]"
                placeholder="000000"
              />
              <button onClick={confirmEnable} disabled={pending !== null || confirmCode.length !== 6} className="btn btn-primary btn-sm">
                {pending === "enable" ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
                {t("pr.totpConfirm")}
              </button>
            </div>
            <button
              onClick={() => {
                setSetupSecret(null);
                setConfirmCode("");
              }}
              className="text-[11px] text-muted link-underline"
            >
              {t("pr.totpCancel")}
            </button>
          </div>
        ) : status?.enabled ? (
          <div className="flex flex-wrap gap-2">
            {showRegen ? (
              <div className="w-full space-y-2 rounded-2xl border border-line bg-canvas/60 p-4">
                <p className="text-[12px] text-muted">
                  {t("pr.totpRegenerateWarning")}
                </p>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={regenPassword}
                  onChange={(e) => setRegenPassword(e.target.value)}
                  className="input w-full"
                  placeholder={t("pr.currentPassword")}
                />
                <div className="flex gap-2">
                  <button onClick={regenerate} disabled={pending !== null || !regenPassword} className="btn btn-primary btn-sm">
                    {pending === "regenerate-backup-codes" ? <Loader2 size={13} className="animate-spin" /> : null}
                    {t("pr.totpConfirm")}
                  </button>
                  <button onClick={() => setShowRegen(false)} className="btn btn-ghost btn-sm">
                    {t("pr.totpCancel")}
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setShowRegen(true)} className="btn btn-ghost btn-sm">
                {t("pr.totpRegenerateBackup")}
              </button>
            )}

            {showDisable ? (
              <div className="w-full space-y-2 rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4">
                <p className="text-[12px] text-muted">{t("pr.totpDisableConfirm")}</p>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  className="input w-full"
                  placeholder={t("pr.currentPassword")}
                />
                <div className="flex gap-2">
                  <button onClick={disable} disabled={pending !== null || !disablePassword} className="btn btn-primary btn-sm text-rose-200">
                    {pending === "disable" ? <Loader2 size={13} className="animate-spin" /> : null}
                    {t("pr.totpDisable")}
                  </button>
                  <button onClick={() => setShowDisable(false)} className="btn btn-ghost btn-sm">
                    {t("pr.totpCancel")}
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setShowDisable(true)} className="btn btn-ghost btn-sm text-rose-300">
                <ShieldOff size={13} />
                {t("pr.totpDisable")}
              </button>
            )}
          </div>
        ) : (
          <button onClick={startSetup} disabled={pending !== null} className="btn btn-primary btn-sm">
            {pending === "setup" ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
            {t("pr.totpEnable")}
          </button>
        )}

        {error ? (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-[12px] text-rose-200">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
