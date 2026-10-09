"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, KeyRound, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { api } from "@/lib/client";

export function LoginForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Set once the password step returns requiresTotp — the form then asks
  // for the second factor instead of creating a session.
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);

  const mapError = (message: string) =>
    message.includes("Too many")
      ? t("err.tooMany")
      : message.includes("Invalid email or password")
        ? t("err.invalidCredentials")
        : message.includes("expired")
          ? t("err.challengeExpired")
          : message.includes("Invalid code")
            ? t("err.invalidCode")
            : message;

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await api<{ user?: { name: string }; requiresTotp?: boolean; challenge?: string }>(
      "/api/auth/login",
      { method: "POST", body: { email, password } },
    );
    setPending(false);
    if (!result.ok) {
      setError(mapError(result.error));
      return;
    }
    if (result.data.requiresTotp && result.data.challenge) {
      setChallenge(result.data.challenge);
      return;
    }
    router.replace("/");
    router.refresh();
  };

  const submitTotp = async (event: FormEvent) => {
    event.preventDefault();
    if (!challenge) return;
    setPending(true);
    setError(null);
    const result = await api<{ user: { name: string } }>("/api/auth/login/totp", {
      method: "POST",
      body: { challenge, code },
    });
    setPending(false);
    if (!result.ok) {
      setError(mapError(result.error));
      return;
    }
    router.replace("/");
    router.refresh();
  };

  if (challenge) {
    return (
      <form onSubmit={submitTotp} className="space-y-4">
        <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
          <ShieldCheck size={15} className="text-accent" />
          {t("lg.totpTitle")}
        </div>
        <p className="text-[12.5px] leading-relaxed text-muted">{t("lg.totpSubtitle")}</p>

        <div>
          <label htmlFor="totp-code" className="label mb-2 block">
            {t("lg.totpCode")}
          </label>
          <div className="relative">
            <KeyRound size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              id="totp-code"
              type="text"
              inputMode={useBackupCode ? "text" : "numeric"}
              autoComplete="one-time-code"
              required
              autoFocus
              maxLength={useBackupCode ? 11 : 6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="input pl-10 font-mono tracking-[0.2em]"
              placeholder={useBackupCode ? "XXXXX-XXXXX" : "000000"}
            />
          </div>
        </div>

        {error ? (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 animate-pop">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={pending} className="btn btn-primary w-full">
          {pending ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
          {pending ? t("lg.verifying") : t("lg.totpVerify")}
        </button>

        <div className="flex items-center justify-between text-[11px]">
          <button
            type="button"
            onClick={() => {
              setChallenge(null);
              setCode("");
              setError(null);
            }}
            className="inline-flex items-center gap-1 text-muted link-underline"
          >
            <ArrowLeft size={12} />
            {t("lg.totpBack")}
          </button>
          <button
            type="button"
            onClick={() => {
              setUseBackupCode((v) => !v);
              setCode("");
              setError(null);
            }}
            className="text-muted link-underline"
          >
            {useBackupCode ? t("lg.totpUseApp") : t("lg.totpUseBackup")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={submitPassword} className="space-y-4">
      <div>
        <label htmlFor="email" className="label mb-2 block">
          {t("lg.email")}
        </label>
        <div className="relative">
          <Mail size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            id="email"
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input pl-10"
            placeholder="you@company.io"
          />
        </div>
      </div>

      <div>
        <label htmlFor="password" className="label mb-2 block">
          {t("lg.password")}
        </label>
        <div className="relative">
          <Lock size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input pl-10"
            placeholder="••••••••••"
          />
        </div>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 animate-pop">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className="btn btn-primary w-full">
        {pending ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
        {pending ? t("lg.verifying") : t("lg.enter")}
        {!pending && <ArrowRight size={15} />}
      </button>

      <p className="text-center text-[11px] text-faint">
        <Link href="/api/health" className="text-muted link-underline">
          {t("lg.health")}
        </Link>
      </p>
    </form>
  );
}
