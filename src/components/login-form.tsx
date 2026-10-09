"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, KeyRound, Loader2, Lock, Mail } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { api } from "@/lib/client";

export function LoginForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await api<{ user: { name: string } }>("/api/auth/login", {
      method: "POST",
      body: { email, password },
    });
    if (!result.ok) {
      setError(
        result.error.includes("Too many")
          ? t("err.tooMany")
          : result.error.includes("Invalid")
            ? t("err.invalidCredentials")
            : result.error,
      );
      setPending(false);
      return;
    }
    router.replace("/");
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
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
