"use client";

import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { ActionButton, ErrorNote, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { CopyButton } from "@/components/secret";
import { Time } from "@/components/time";

const URL = "/api/profile/telegram";

export function ProfileTelegram({ linked, enabled, botConfigured }: { linked: boolean; enabled: boolean; botConfigured: boolean }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [pairing, setPairing] = useState<{ code: string; expiresAt: string; link: string | null } | null>(null);

  if (!botConfigured && !linked) return <p className="p-4 text-[14.5px] text-muted">{t("pr.tgNoBot")}</p>;

  if (linked) {
    return (
      <div className="space-y-3 p-4">
        <p className="text-[14.5px]">{t(enabled ? "pr.tgOn" : "pr.tgMuted")}</p>
        <div className="flex flex-wrap items-start gap-2">
          <ActionButton url={URL} body={{ action: "test" }} toast={t("tgs.testSent")}>
            {t("tgs.test")}
          </ActionButton>
          <ActionButton url={URL} body={{ action: enabled ? "mute" : "unmute" }} toast={t("common.saved")}>
            {t(enabled ? "pr.tgMute" : "pr.tgUnmute")}
          </ActionButton>
          <ActionButton url={URL} body={{ action: "unlink" }} confirm={t("pr.tgUnlinkAsk")}>
            {t("pr.tgUnlink")}
          </ActionButton>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 p-4">
      {pairing ? (
        <>
          <p className="text-[14.5px]">{t("pr.tgSend")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-control bg-surface-2 px-3 py-1.5 font-mono text-[16px]">/start {pairing.code}</code>
            <CopyButton text={`/start ${pairing.code}`} />
            {pairing.link ? (
              <a href={pairing.link} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                <ExternalLink size={14} /> {t("pr.tgOpen")}
              </a>
            ) : null}
          </div>
          <p className="text-[13.5px] text-muted">
            {t("pr.tgUntil")} <Time value={pairing.expiresAt} style="time" />
          </p>
        </>
      ) : (
        <button type="button" disabled={pending} className="btn btn-primary" onClick={() => void run<{ code: string; expiresAt: string; link: string | null }>(URL, { method: "POST", body: { action: "pair-code" } }, { then: setPairing })}>
          {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("pr.tgConnect")}
        </button>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
