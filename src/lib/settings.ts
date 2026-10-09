import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";

export type TelegramSettings = {
  botToken: string;
  botUsername: string;
  defaultChatId: string;
  alertOnDeclare: boolean;
  alertOnResolve: boolean;
  alertOnReminders: boolean;
  alertOnOncall: boolean;
  alertOnEscalation: boolean;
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
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  telegram: {
    botToken: "",
    botUsername: "",
    defaultChatId: "",
    alertOnDeclare: true,
    alertOnResolve: true,
    alertOnReminders: true,
    alertOnOncall: true,
    alertOnEscalation: true,
    pollingEnabled: true,
    webhookSecret: "",
    pendingPairings: [],
  },
  statusPagePublic: process.env.STATUS_PAGE_PUBLIC !== "false",
  slaSev1Minutes: 30,
};

const SETTINGS_KEY = "app";

const globalForSettings = globalThis as typeof globalThis & {
  __opsdeckSettings?: { value: AppSettings; at: number };
};

export async function getSettings(force = false): Promise<AppSettings> {
  const cached = globalForSettings.__opsdeckSettings;
  if (!force && cached && Date.now() - cached.at < 5_000) return cached.value;

  let value = DEFAULT_APP_SETTINGS;
  try {
    const rows = await db.select().from(settings).where(eq(settings.key, SETTINGS_KEY)).limit(1);
    if (rows[0]) {
      value = {
        ...DEFAULT_APP_SETTINGS,
        ...(rows[0].value as Partial<AppSettings>),
        telegram: { ...DEFAULT_APP_SETTINGS.telegram, ...(rows[0].value as AppSettings).telegram },
      };
    }
  } catch {
    /* database not ready — defaults are safe */
  }

  globalForSettings.__opsdeckSettings = { value, at: Date.now() };
  return value;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  // Locks the settings row for the transaction so two concurrent patches
  // (e.g. a Telegram pairing code being issued while an admin saves the
  // alerting toggles) merge onto each other instead of one clobbering the
  // other's read-modify-write.
  const next = await db.transaction(async (tx) => {
    const rows = await tx.select().from(settings).where(eq(settings.key, SETTINGS_KEY)).for("update").limit(1);
    const current: AppSettings = rows[0]
      ? {
          ...DEFAULT_APP_SETTINGS,
          ...(rows[0].value as Partial<AppSettings>),
          telegram: { ...DEFAULT_APP_SETTINGS.telegram, ...(rows[0].value as AppSettings).telegram },
        }
      : DEFAULT_APP_SETTINGS;

    const merged: AppSettings = {
      ...current,
      ...patch,
      telegram: { ...current.telegram, ...(patch.telegram ?? {}) },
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

  globalForSettings.__opsdeckSettings = { value: next, at: Date.now() };
  return next;
}

export function invalidateSettingsCache() {
  globalForSettings.__opsdeckSettings = undefined;
}

export function telegramConfigured(value: AppSettings = DEFAULT_APP_SETTINGS) {
  return Boolean(value.telegram.botToken);
}
