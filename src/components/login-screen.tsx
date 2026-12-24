"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { AuroraScene } from "@/components/aurora-scene";
import { ErrorNote, Field } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Brand } from "@/components/logo";
import { api } from "@/lib/client";
import { LOCALES, LOCALE_META } from "@/lib/dictionaries";
import type { Effects } from "@/lib/preferences";
import { cn } from "@/lib/utils";

export function LoginScreen({ effects, workspaceName }: { effects: Effects; workspaceName: string }) {
  const { t, locale, setLocale } = useI18n();
  const [form, setForm] = useState({ email: "", password: "", code: "" });
  const [challenge, setChallenge] = useState<string | null>(null);
  const [recovery, setRecovery] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "pending" | "error" | "ok">("idle");
  const pending = state === "pending" || state === "ok";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState("pending");
    setError(null);
    const result = challenge
      ? await api<{ challenge?: string; start?: string }>("/api/auth/login/totp", { method: "POST", body: { challenge, code: form.code } })
      : await api<{ challenge?: string; start?: string }>("/api/auth/login", { method: "POST", body: { email: form.email, password: form.password } });
    if (!result.ok) {
      setError(result.error);
      setState("error");
      return;
    }
    if (result.data.challenge) {
      setChallenge(result.data.challenge);
      setState("idle");
      return;
    }
    // A browser drops a Secure cookie that came over plain HTTP, and the sign-in page would just come back without a word.
    const session = await api<{ authenticated: boolean }>("/api/auth/session");
    if (session.ok && !session.data.authenticated) {
      setError(t("login.cookieBlocked"));
      setState("error");
      return;
    }
    // A full load, not a client transition: everything cached belongs to the signed-out page.
    setState("ok");
    setTimeout(() => window.location.assign(result.data.start ?? "/"), 350);
  };

  return (
    <div className="relative isolate grid min-h-dvh lg:grid-cols-[minmax(420px,34vw)_minmax(0,1fr)]">
      <main className="flex flex-col justify-between gap-10 px-6 py-7 sm:px-12 lg:border-r lg:border-line lg:py-9">
        <Brand size={30} name={workspaceName} />
        <form onSubmit={submit} className="w-full max-w-[360px] space-y-4 max-lg:mx-auto">
          <h1 className="mb-6 text-[21px]">{t(challenge ? "login.secondStep" : "login.title")}</h1>
          {challenge ? (
            <>
              <Field key="code" label={t(recovery ? "login.recoveryCode" : "login.code")} hint={t(recovery ? "login.recoveryHint" : "login.codeHint")}>
                <input required autoFocus autoComplete="one-time-code" inputMode={recovery ? "text" : "numeric"} maxLength={recovery ? 11 : 6} className="input figure text-[22px]" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />
              </Field>
            </>
          ) : (
            <>
              <Field key="email" label={t("login.email")}>
                <input required autoFocus type="email" autoComplete="username" className="input" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
              </Field>
              <Field key="password" label={t("login.password")}>
                <span className="relative block">
                  <input required type={visible ? "text" : "password"} autoComplete="current-password" className="input pr-12" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
                  <button type="button" aria-pressed={visible} aria-label={t("login.showPassword")} title={t("login.showPassword")} onClick={() => setVisible(!visible)} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-control text-muted hover:text-ink">
                    {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </Field>
            </>
          )}
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" disabled={pending} className="btn btn-primary w-full">
            {pending ? <Loader2 size={16} className="animate-spin" /> : null} {t("login.enter")}
          </button>
          {challenge ? (
            <div className="flex justify-between gap-4 text-[14px]">
              <button
                type="button"
                className="link"
                onClick={() => {
                  setRecovery(!recovery);
                  setForm({ ...form, code: "" });
                }}
              >
                {t(recovery ? "login.useApp" : "login.useRecovery")}
              </button>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setChallenge(null);
                  setError(null);
                  setForm({ ...form, password: "", code: "" });
                }}
              >
                {t("login.back")}
              </button>
            </div>
          ) : (
            <p className="text-[13.5px] text-muted">{t("login.forgot")}</p>
          )}
        </form>
        <div className="-mx-2 flex gap-1" role="group" aria-label={t("common.language")}>
          {LOCALES.map((value) => (
            <button key={value} type="button" lang={value} aria-pressed={value === locale} onClick={() => setLocale(value)} className={cn("min-h-8 rounded-tag px-2 text-[13px] transition-colors hover:text-ink", value === locale ? "font-medium text-ink" : "text-muted")}>
              {LOCALE_META[value].label}
            </button>
          ))}
        </div>
      </main>
      <aside className="login-sky">
        <AuroraScene variant="login" effects={effects} />
        <div className="absolute bottom-0 left-0 max-w-[620px] space-y-3 p-12 max-lg:hidden xl:p-16">
          <p className="text-balance font-display text-[clamp(20px,1.8vw,27px)] font-medium leading-[1.35] tracking-[-0.03em]">{t("login.hero")}</p>
          <p className="text-[15px] text-muted">{t("login.heroHint")}</p>
        </div>
      </aside>
    </div>
  );
}
