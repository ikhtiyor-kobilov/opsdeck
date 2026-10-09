import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { DEFAULT_LOCALE, isLocale, translate, type DictKey, type Locale } from "@/lib/dictionaries";

export const LOCALE_COOKIE = "opsdeck_locale";
export { DEFAULT_LOCALE, translate };
export type { Locale, DictKey };

export type Translator = (key: DictKey | string, vars?: Record<string, string | number>) => string;

/**
 * Locale resolution order: cookie → user preference (DB) → default (uz).
 * The cookie wins so a shared account can switch language without persisting
 * it for everyone, while the DB value keeps the user's own default.
 */
export async function resolveLocale(): Promise<Locale> {
  const jar = await cookies();
  const cookieLocale = jar.get(LOCALE_COOKIE)?.value;
  if (isLocale(cookieLocale)) return cookieLocale;
  try {
    const user = await getCurrentUser();
    if (user && isLocale(user.locale)) return user.locale;
  } catch {
    /* database not reachable yet */
  }
  return DEFAULT_LOCALE;
}

export async function getI18n(): Promise<{ locale: Locale; t: Translator }> {
  const locale = await resolveLocale();
  return { locale, t: (key, vars) => translate(locale, key, vars) };
}

export function makeTranslator(locale: Locale): Translator {
  return (key, vars) => translate(locale, key, vars);
}
