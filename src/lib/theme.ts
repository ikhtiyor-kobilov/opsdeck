import type { Density, Effects } from "@/lib/preferences";

export const THEME_COOKIE = "opscraft_theme";
export const SIDEBAR_COOKIE = "opscraft_sidebar";
export const EFFECTS_COOKIE = "opscraft_effects";
export const DENSITY_COOKIE = "opscraft_density";
const THEMES = ["auto", "day", "night"] as const;
export type Theme = (typeof THEMES)[number];

export function isTheme(value: string | undefined): value is Theme {
  return THEMES.includes(value as Theme);
}

export function resolveTheme(theme: Theme, systemIsLight: boolean): "day" | "night" {
  if (theme === "auto") return systemIsLight ? "day" : "night";
  return theme;
}

/** Browser only. The theme belongs to the device, not the account: a phone at night, a monitor by day. */
export function applyTheme(theme: Theme) {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.dataset.theme = resolveTheme(theme, window.matchMedia("(prefers-color-scheme: light)").matches);
}

/** Browser only. Kept in cookies as well, so the next first paint already has it. */
export function applyLook(look: { effects?: Effects; density?: Density }) {
  for (const [name, cookie, value] of [
    ["effects", EFFECTS_COOKIE, look.effects],
    ["density", DENSITY_COOKIE, look.density],
  ] as const) {
    if (!value) continue;
    document.documentElement.dataset[name] = value;
    document.cookie = `${cookie}=${value}; path=/; max-age=31536000; samesite=lax`;
  }
}

/**
 * Runs in <head> before the first paint, so the page never flashes the other
 * theme. Dark is the default; "auto" is a choice and follows the system.
 */
export const THEME_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(auto|day|night)/),t=m?m[1]:"night";if(t==="auto")t=matchMedia("(prefers-color-scheme: light)").matches?"day":"night";document.documentElement.dataset.theme=t}catch(e){}})()`;
