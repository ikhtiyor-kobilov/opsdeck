import { admin } from "@/lib/dictionary/admin";
import { core } from "@/lib/dictionary/core";
import { knowledge } from "@/lib/dictionary/knowledge";
import { ops } from "@/lib/dictionary/ops";
import { platform } from "@/lib/dictionary/platform";
import { work } from "@/lib/dictionary/work";

/**
 * Every entry carries all locales together ([uz, en, ru]), so none can be
 * translated into only two. `dictionaries.test.ts` checks that each key the
 * source asks for exists.
 */

export const LOCALES = ["uz", "en", "ru"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_META: Record<Locale, { label: string; short: string }> = {
  uz: { label: "Oʻzbekcha", short: "UZ" },
  en: { label: "English", short: "EN" },
  ru: { label: "Русский", short: "RU" },
};

export const DEFAULT_LOCALE: Locale = "uz";

const entries = { ...core, ...ops, ...work, ...knowledge, ...platform, ...admin };

export type DictKey = keyof typeof entries;

function build(locale: Locale) {
  const index = LOCALES.indexOf(locale);
  const dict: Record<string, string> = {};
  for (const [key, values] of Object.entries(entries)) {
    dict[key] = values[index] ?? values[0];
  }
  return dict;
}

export const dictionaries: Record<Locale, Record<string, string>> = {
  uz: build("uz"),
  en: build("en"),
  ru: build("ru"),
};

export function translate(
  locale: Locale,
  key: DictKey | string,
  vars?: Record<string, string | number>,
) {
  const raw = dictionaries[locale]?.[key] ?? dictionaries.uz[key] ?? String(key);
  if (!vars) return raw;
  return raw.replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
    vars[name] === undefined ? `{{${name}}}` : String(vars[name]),
  );
}

export function isLocale(value: string | undefined | null): value is Locale {
  return Boolean(value && (LOCALES as readonly string[]).includes(value));
}
