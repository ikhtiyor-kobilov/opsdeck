import { z } from "zod";
import { SECTION_KEYS, type SectionKey } from "@/lib/sections";

/** What one person changes for themselves. Stored with the account, so it follows them to any device. */
export const EFFECTS = ["full", "calm", "off"] as const;
export type Effects = (typeof EFFECTS)[number];
export const DENSITIES = ["comfortable", "compact"] as const;
export type Density = (typeof DENSITIES)[number];
export const TELEGRAM_KINDS = ["tasks", "reminders"] as const;
export type TelegramKind = (typeof TELEGRAM_KINDS)[number];

const section = z.enum(SECTION_KEYS as [SectionKey, ...SectionKey[]]);

const telegramKinds = z.object({ tasks: z.boolean(), reminders: z.boolean() });

export const preferencesSchema = z.object({
  /** Null follows the workspace default. */
  effects: z.enum(EFFECTS).nullable(),
  density: z.enum(DENSITIES),
  /** The section that opens after signing in; null is the overview. */
  startPage: section.nullable(),
  /** Left out of this person's menu only. The pages stay reachable. */
  hidden: z.array(section).max(SECTION_KEYS.length),
  telegram: telegramKinds,
});
export type Preferences = z.infer<typeof preferencesSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  effects: null,
  density: "comfortable",
  startPage: null,
  hidden: [],
  telegram: { tasks: true, reminders: true },
};

/** Field by field, so one unknown value from an older version does not reset the rest. */
export function readPreferences(stored: unknown): Preferences {
  const input = (stored ?? {}) as Record<string, unknown>;
  const take = <K extends keyof Preferences>(key: K): Preferences[K] => {
    const parsed = preferencesSchema.shape[key].safeParse(input[key]);
    return (parsed.success ? parsed.data : DEFAULT_PREFERENCES[key]) as Preferences[K];
  };
  // A section that has left the product must not bring back the ones a person has hidden.
  const hidden = Array.isArray(input.hidden) ? SECTION_KEYS.filter((key) => (input.hidden as unknown[]).includes(key)) : DEFAULT_PREFERENCES.hidden;
  return { effects: take("effects"), density: take("density"), startPage: take("startPage"), hidden, telegram: take("telegram") };
}
