import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { readPreferences, type Effects } from "@/lib/preferences";
import { DEFAULT_SECTIONS, openSections, readSections, type SectionAccess, type SectionKey } from "@/lib/sections";

export type TelegramSettings = {
  botToken: string;
  defaultChatId: string;
  alertOnDeclare: boolean;
  alertOnResolve: boolean;
  alertOnReminders: boolean;
  alertOnEscalation: boolean;
  /** Assigned and overdue tasks, sent to the assignee only. */
  alertOnTasks: boolean;
  /** Long-polling works behind NAT without a public URL (webhook alternative). */
  pollingEnabled: boolean;
  /** Shared secret Telegram sends back on every webhook call. */
  webhookSecret: string;
  /** One-time codes that bind a Telegram chat to a workspace user. */
  pendingPairings: { userId: number; code: string; expiresAt: string }[];
};

export type AppSettings = {
  telegram: TelegramSettings;
  /** Public /status page. Disable to keep even aggregate health internal. */
  statusPagePublic: boolean;
  /** Minutes a SEV1 incident can stay unresolved before the escalation alert fires. */
  slaSev1Minutes: number;
  /** Which roles see which part of the console. */
  sections: SectionAccess;
  /** Shown next to the logo and in the tab title. Empty = the product name alone. */
  workspaceName: string;
  /** Scene quality for everybody who has not chosen their own. */
  effects: Effects;
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  telegram: {
    botToken: "",
    defaultChatId: "",
    alertOnDeclare: true,
    alertOnResolve: true,
    alertOnReminders: true,
    alertOnEscalation: true,
    alertOnTasks: true,
    pollingEnabled: true,
    webhookSecret: "",
    pendingPairings: [],
  },
  statusPagePublic: true,
  slaSev1Minutes: 30,
  sections: DEFAULT_SECTIONS,
  workspaceName: "",
  effects: "full",
};

const SETTINGS_KEY = "app";

/** Stored values over the defaults, so settings from an older version stay valid. */
function readStored(stored: unknown): AppSettings {
  const value = (stored ?? {}) as Partial<AppSettings>;
  return {
    ...DEFAULT_APP_SETTINGS,
    ...value,
    telegram: { ...DEFAULT_APP_SETTINGS.telegram, ...value.telegram },
    sections: readSections(value.sections),
  };
}

const globalForSettings = globalThis as typeof globalThis & {
  __opscraftSettings?: { value: AppSettings; at: number };
};

export async function getSettings(force = false): Promise<AppSettings> {
  const cached = globalForSettings.__opscraftSettings;
  if (!force && cached && Date.now() - cached.at < 5_000) return cached.value;

  let value: AppSettings = DEFAULT_APP_SETTINGS;
  try {
    const rows = await db.select().from(settings).where(eq(settings.key, SETTINGS_KEY)).limit(1);
    if (rows[0]) {
      value = readStored(rows[0].value);
    }
  } catch {
    /* database not ready — defaults are safe */
  }

  // The environment can close the status page for good; the console cannot reopen it.
  if (process.env.STATUS_PAGE_PUBLIC === "false") value = { ...value, statusPagePublic: false };
  globalForSettings.__opscraftSettings = { value, at: Date.now() };
  return value;
}

type SettingsPatch = Partial<Omit<AppSettings, "sections" | "telegram">> & { sections?: Partial<SectionAccess>; telegram?: Partial<TelegramSettings> };

export async function updateSettings(patch: SettingsPatch): Promise<AppSettings> {
  // Locks the settings row for the transaction so two concurrent patches
  // (e.g. a Telegram pairing code being issued while an admin saves the
  // alerting toggles) merge onto each other instead of one clobbering the
  // other's read-modify-write.
  const next = await db.transaction(async (tx) => {
    const rows = await tx.select().from(settings).where(eq(settings.key, SETTINGS_KEY)).for("update").limit(1);
    const current = readStored(rows[0]?.value);

    const merged: AppSettings = {
      ...current,
      ...patch,
      telegram: { ...current.telegram, ...patch.telegram },
      sections: readSections({ ...current.sections, ...patch.sections }),
    };

    await tx
      .insert(settings)
      .values({ key: SETTINGS_KEY, value: merged as unknown as Record<string, unknown>, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: merged as unknown as Record<string, unknown>, updatedAt: new Date() },
      });
    return merged;
  });

  globalForSettings.__opscraftSettings = undefined;
  return getSettings(true);
}

/** The sections this role may open right now. */
export async function sectionsFor(role: string): Promise<Set<SectionKey>> {
  return new Set(openSections((await getSettings()).sections, role));
}

/** The page this person chose to start on, as long as they may still open it. */
export async function startPath(user: { role: string; preferences: unknown }): Promise<string> {
  const { startPage } = readPreferences(user.preferences);
  return startPage && (await sectionsFor(user.role)).has(startPage) ? `/${startPage}` : "/";
}

export function telegramConfigured(value: AppSettings = DEFAULT_APP_SETTINGS) {
  return Boolean(value.telegram.botToken);
}
