"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { translate, type Locale } from "@/lib/dictionaries";

type I18nContextValue = {
  locale: Locale;
  /** The signed-in user's zone. Every time on screen and in forms is in it. */
  timeZone: string;
  t: (key: string, vars?: Record<string, string | number>) => string;
  setLocale: (locale: Locale) => void;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ locale, timeZone = "UTC", signedIn = true, children }: { locale: Locale; timeZone?: string; signedIn?: boolean; children: ReactNode }) {
  const router = useRouter();
  const [current, setCurrent] = useState<Locale>(locale);

  const setLocale = useCallback(
    (next: Locale) => {
      document.cookie = `opscraft_locale=${next}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = next;
      setCurrent(next);
      // Before sign-in there is no profile to save to; the cookie is enough.
      if (!signedIn) return;
      void api("/api/profile", { method: "PATCH", body: { locale: next } }).finally(() => router.refresh());
    },
    [router, signedIn],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ locale: current, timeZone, t: (key, vars) => translate(current, key, vars), setLocale }),
    [current, timeZone, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside <I18nProvider>");
  return context;
}
