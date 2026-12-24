"use client";

import { useState, type ReactNode } from "react";
import { Moon, Sun, SunMoon } from "lucide-react";
import { CheckField, ErrorNote, Field, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { SectionIcon } from "@/components/section-icon";
import { LOCALES, LOCALE_META } from "@/lib/dictionaries";
import { DENSITIES, EFFECTS, TELEGRAM_KINDS, type Effects, type Preferences } from "@/lib/preferences";
import { SECTION_GROUPS, type SectionGroup, type SectionKey } from "@/lib/sections";
import { applyLook, applyTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Saves one preference at a time, as soon as it is chosen. */
function usePreference(initial: Preferences) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [value, setValue] = useState(initial);
  const save = async (patch: Partial<Preferences>) => {
    const before = value;
    setValue({ ...value, ...patch });
    const ok = await run("/api/profile", { method: "PATCH", body: { preferences: patch } }, { toast: t("common.saved") });
    if (!ok) setValue(before);
    return ok;
  };
  return { value, save, pending, error };
}

function Choices<T extends string>({ label, hint, value, options, onChange }: { label: string; hint?: string; value: T; options: { value: T; label: ReactNode; hint?: string }[]; onChange: (value: T) => void }) {
  return (
    <fieldset>
      <legend className="label mb-2">{label}</legend>
      <div className={cn("grid gap-2", options.length % 3 === 0 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {options.map((option) => (
          <label key={option.value} className={cn("choice", option.value === value && "is-on")}>
            <input type="radio" name={label} className="sr-only" checked={option.value === value} onChange={() => onChange(option.value)} />
            <span className="flex items-center gap-2 text-[15px] font-medium">{option.label}</span>
            {option.hint ? <span className="text-[13px] text-muted">{option.hint}</span> : null}
          </label>
        ))}
      </div>
      {hint ? <p className="mt-2 text-[13px] text-muted">{hint}</p> : null}
    </fieldset>
  );
}

export function Appearance({ preferences, theme: initialTheme, workspaceEffects, open }: { preferences: Preferences; theme: Theme; workspaceEffects: Effects; open: SectionKey[] }) {
  const { t, locale, setLocale } = useI18n();
  const { value, save, error } = usePreference(preferences);
  const [theme, setTheme] = useState(initialTheme);
  /** Seen at once, taken back when the server refuses it. */
  const change = async (patch: Partial<Pick<Preferences, "effects" | "density">>) => {
    const look = (from: Preferences) => applyLook({ effects: from.effects ?? workspaceEffects, density: from.density });
    look({ ...value, ...patch });
    if (!(await save(patch))) look(value);
  };
  return (
    <div className="space-y-6 p-4">
      <Choices<Theme>
        label={t("common.theme")}
        value={theme}
        onChange={(next) => {
          setTheme(next);
          applyTheme(next);
        }}
        options={[
          { value: "night", label: <><Moon size={17} /> {t("common.themeNight")}</> },
          { value: "day", label: <><Sun size={17} /> {t("common.themeDay")}</> },
          { value: "auto", label: <><SunMoon size={17} /> {t("common.themeAuto")}</> },
        ]}
      />
      <Choices label={t("common.language")} value={locale} onChange={setLocale} options={LOCALES.map((option) => ({ value: option, label: LOCALE_META[option].label }))} />
      <Choices
        label={t("set.effects")}
        hint={t("set.effectsHint")}
        value={value.effects ?? "default"}
        onChange={(next) => void change({ effects: next === "default" ? null : (next as Preferences["effects"]) })}
        options={[{ value: "default", label: t("set.default"), hint: t(`fx.${workspaceEffects}`) }, ...EFFECTS.map((effect) => ({ value: effect as string, label: t(`fx.${effect}`), hint: t(`fx.${effect}.hint`) }))]}
      />
      <Choices label={t("set.density")} value={value.density} onChange={(density) => void change({ density })} options={DENSITIES.map((density) => ({ value: density, label: t(`set.density.${density}`), hint: t(`set.density.${density}.hint`) }))} />
      <Field label={t("set.start")} hint={t("set.startHint")} className="max-w-sm">
        <select className="input" value={value.startPage ?? ""} onChange={(event) => void save({ startPage: (event.target.value || null) as SectionKey | null })}>
          <option value="">{t("nav.deck")}</option>
          {open.map((key) => (
            <option key={key} value={key}>
              {t(`nav.${key}`)}
            </option>
          ))}
        </select>
      </Field>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

export function MenuChoice({ preferences, open }: { preferences: Preferences; open: SectionKey[] }) {
  const { t } = useI18n();
  const { value, save, error } = usePreference(preferences);
  return (
    <div className="space-y-5 p-4">
      {(Object.keys(SECTION_GROUPS) as SectionGroup[]).map((group) => {
        const keys = SECTION_GROUPS[group].filter((key: SectionKey) => open.includes(key)) as SectionKey[];
        if (keys.length === 0) return null;
        return (
          <fieldset key={group}>
            <legend className="label mb-2.5">{t(`nav.${group}`)}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {keys.map((key) => (
                <CheckField
                  key={key}
                  label={
                    <span className="inline-flex items-center gap-2">
                      <SectionIcon section={key} size={16} /> {t(`nav.${key}`)}
                    </span>
                  }
                  hint={t(`sec.${key}`)}
                  checked={!value.hidden.includes(key)}
                  onChange={(on) => save({ hidden: on ? value.hidden.filter((other) => other !== key) : [...value.hidden, key] })}
                />
              ))}
            </div>
          </fieldset>
        );
      })}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

export function TelegramKinds({ preferences }: { preferences: Preferences }) {
  const { t } = useI18n();
  const { value, save, error } = usePreference(preferences);
  return (
    <div className="space-y-3 p-4">
      {TELEGRAM_KINDS.map((kind) => (
        <CheckField key={kind} label={t(`set.tg.${kind}`)} hint={t(`set.tg.${kind}.hint`)} checked={value.telegram[kind]} onChange={(on) => save({ telegram: { ...value.telegram, [kind]: on } })} />
      ))}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
