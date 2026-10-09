"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import {
  LOCALES,
  LOCALE_META,
  translate,
  type DictKey,
  type Locale,
} from "@/lib/dictionaries";

type I18nContextValue = {
  locale: Locale;
  t: (key: DictKey | string, vars?: Record<string, string | number>) => string;
  setLocale: (locale: Locale) => void;
  switching: boolean;
  locales: readonly Locale[];
  meta: typeof LOCALE_META;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  locale: initialLocale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [switching, setSwitching] = useState(false);

  const setLocale = useCallback(
    (next: Locale) => {
      setSwitching(true);
      document.cookie = `opsdeck_locale=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      void api("/api/profile", { method: "PATCH", body: { locale: next } }).finally(() => {
        setLocaleState(next);
        router.refresh();
        setTimeout(() => setSwitching(false), 450);
      });
    },
    [router],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      t: (key, vars) => translate(locale, key, vars),
      setLocale,
      switching,
      locales: LOCALES,
      meta: LOCALE_META,
    }),
    [locale, setLocale, switching],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used inside <I18nProvider>");
  }
  return context;
}
