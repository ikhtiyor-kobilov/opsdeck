"use client";

import { useMemo, useState } from "react";
import { Download, Loader2, ShieldCheck } from "lucide-react";
import { encode } from "uqr";
import { ErrorNote, Field, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { CopyButton } from "@/components/secret";

const URL_TOTP = "/api/profile/totp";

/** Drawn dark on white in both themes: phone cameras need the contrast. */
function QrCode({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(value, { border: 3 });
    let path = "";
    qr.data.forEach((row, y) => row.forEach((dark, x) => (path += dark ? `M${x} ${y}h1v1h-1z` : "")));
    return { size: qr.size, path };
  }, [value]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="size-52 shrink-0 rounded-control border border-line-strong">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#0b1020" />
    </svg>
  );
}

function download(codes: string[]) {
  const url = URL.createObjectURL(new Blob([`OpsDeckBook\n${codes.join("\n")}\n`], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "opsdeckbook-recovery-codes.txt";
  link.click();
  URL.revokeObjectURL(url);
}

export function ProfileTotp({ enabled }: { enabled: boolean }) {
  const { t } = useI18n();
  const { run, pending, error, setError } = useAction();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [asking, setAsking] = useState<"disable" | "regenerate-backup-codes" | null>(null);
  const [value, setValue] = useState("");
  const spinner = pending ? <Loader2 size={15} className="animate-spin" /> : null;
  const reset = () => {
    setSetup(null);
    setAsking(null);
    setValue("");
    setError(null);
  };

  if (codes) {
    return (
      <div className="space-y-3 p-4">
        <p className="max-w-[62ch] text-[14.5px]">{t("2fa.codesHint")}</p>
        <ul className="grid max-w-md grid-cols-2 gap-x-6 gap-y-1 rounded-control border-2 border-solar bg-solar/12 p-3.5 font-mono text-[15px]">
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={codes.join("\n")} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => download(codes)}>
            <Download size={14} /> {t("2fa.download")}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setCodes(null)}>
            {t("2fa.codesSaved")}
          </button>
        </div>
      </div>
    );
  }

  if (setup) {
    return (
      <form
        className="flex flex-wrap gap-6 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void run<{ backupCodes: string[] }>(URL_TOTP, { method: "POST", body: { action: "enable", code: value } }, {
            then: (data) => {
              reset();
              setCodes(data.backupCodes);
            },
          });
        }}
      >
        <QrCode value={setup.uri} label={t("2fa.qr")} />
        <div className="min-w-0 flex-1 basis-72 space-y-4">
          <p className="text-[14.5px]">{t("2fa.scan")}</p>
          <div>
            <p className="label">{t("2fa.manual")}</p>
            <div className="mt-1 flex items-center gap-2">
              <code className="break-all font-mono text-[14px]">{setup.secret.match(/.{1,4}/g)?.join(" ")}</code>
              <CopyButton text={setup.secret} />
            </div>
          </div>
          <Field label={t("2fa.enterCode")}>
            <input required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} className="input figure w-40 text-[19px]" value={value} onChange={(event) => setValue(event.target.value.replace(/\D/g, ""))} />
          </Field>
          <ErrorNote>{error}</ErrorNote>
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className="btn btn-primary">
              {spinner} {t("2fa.enable")}
            </button>
            <button type="button" className="btn btn-ghost" onClick={reset}>
              {t("common.cancel")}
            </button>
          </div>
        </div>
      </form>
    );
  }

  if (!enabled) {
    return (
      <div className="space-y-3 p-4">
        <button type="button" disabled={pending} className="btn btn-primary" onClick={() => void run<{ secret: string; uri: string }>(URL_TOTP, { method: "POST", body: { action: "setup" } }, { then: setSetup })}>
          {pending ? spinner : <ShieldCheck size={16} />} {t("2fa.turnOn")}
        </button>
        <ErrorNote>{error}</ErrorNote>
      </div>
    );
  }

  if (asking) {
    return (
      <form
        className="max-w-md space-y-4 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void run<{ backupCodes?: string[] }>(URL_TOTP, { method: "POST", body: { action: asking, password: value } }, {
            toast: asking === "disable" ? t("2fa.disabled") : undefined,
            then: (data) => {
              reset();
              if (data.backupCodes) setCodes(data.backupCodes);
            },
          });
        }}
      >
        <p className="text-[14.5px]">{t(asking === "disable" ? "2fa.disableHint" : "2fa.regenerateHint")}</p>
        <Field label={t("pw.current")}>
          <input required autoFocus type="password" autoComplete="current-password" className="input" value={value} onChange={(event) => setValue(event.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className={asking === "disable" ? "btn btn-danger" : "btn btn-primary"}>
            {spinner} {t(asking === "disable" ? "2fa.turnOff" : "2fa.regenerate")}
          </button>
          <button type="button" className="btn btn-ghost" onClick={reset}>
            {t("common.cancel")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap gap-2 p-4">
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsking("regenerate-backup-codes")}>
        {t("2fa.regenerate")}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsking("disable")}>
        {t("2fa.turnOff")}
      </button>
    </div>
  );
}
