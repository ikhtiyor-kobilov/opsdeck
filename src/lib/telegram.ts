import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { incidents, reminders, services, users } from "@/db/schema";
import { translate, type Locale } from "@/lib/dictionaries";
import { getSettings, updateSettings } from "@/lib/settings";

/**
 * Override with TELEGRAM_API_BASE to run against a local Bot API server
 * (useful for air-gapped installs and integration tests).
 */
const TELEGRAM_API = process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org";

export type TelegramResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

async function callApi<T>(
  method: string,
  payload: Record<string, unknown>,
  token: string,
): Promise<TelegramResult<T>> {
  try {
    const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(7000),
    });
    const body = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: T;
      description?: string;
    };
    if (!response.ok || !body.ok) {
      return { ok: false, error: body.description ?? `http_${response.status}` };
    }
    return { ok: true, data: body.result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "telegram_failed" };
  }
}

/* --------------------------------------------------------------- bot admin */

export type BotInfo = { id: number; username: string; first_name: string };

export async function getBotInfo(token: string) {
  return callApi<BotInfo>("getMe", {}, token);
}

export async function setWebhook(url: string, secret: string, token: string) {
  return callApi<boolean>(
    "setWebhook",
    { url, secret_token: secret, allowed_updates: ["message", "callback_query"], drop_pending_updates: true },
    token,
  );
}

export type WebhookInfo = {
  url: string;
  has_custom_certificate: boolean;
  pending_update_count: number;
  last_error_message?: string;
  last_error_date?: number;
};

export async function getWebhookInfo(token: string) {
  return callApi<WebhookInfo>("getWebhookInfo", {}, token);
}

export async function deleteWebhook(token: string) {
  return callApi<boolean>("deleteWebhook", { drop_pending_updates: false }, token);
}

export async function setBotCommands(token: string) {
  return callApi<boolean>(
    "setMyCommands",
    {
      commands: [
        { command: "start", description: "Bog'lash / Pairing" },
        { command: "status", description: "Ochiq insidentlar" },
        { command: "reminders", description: "Budilniklarim" },
        { command: "mute", description: "Xabarlarni o'chirish" },
        { command: "unmute", description: "Xabarlarni yoqish" },
        { command: "help", description: "Yordam" },
      ],
    },
    token,
  );
}

/* --------------------------------------------------------------- messaging */

export async function sendTelegramMessage(
  chatId: string,
  html: string,
  options: { silent?: boolean } = {},
): Promise<TelegramResult> {
  const appSettings = await getSettings();
  if (!appSettings.telegram.botToken) return { ok: false, error: "telegram_not_configured" };
  if (!chatId) return { ok: false, error: "missing_chat_id" };
  return callApi("sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    disable_notification: options.silent ?? false,
  }, appSettings.telegram.botToken);
}

export async function sendTelegramToDefaultChat(html: string) {
  const appSettings = await getSettings();
  return sendTelegramMessage(appSettings.telegram.defaultChatId, html);
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* --------------------------------------------------------- pairing codes */

export function generatePairingCode() {
  return `ODB-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function createPairing(userId: number) {
  const appSettings = await getSettings(true);
  const code = generatePairingCode();
  const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
  const pending = [
    ...appSettings.telegram.pendingPairings.filter(
      (pairing) => new Date(pairing.expiresAt).getTime() > Date.now() && pairing.userId !== userId,
    ),
    { userId, code, expiresAt },
  ];
  await updateSettings({ telegram: { ...appSettings.telegram, pendingPairings: pending } });
  return { code, expiresAt };
}

async function consumePairing(code: string) {
  const appSettings = await getSettings(true);
  const match = appSettings.telegram.pendingPairings.find(
    (pairing) => pairing.code.toUpperCase() === code.toUpperCase(),
  );
  if (!match) return null;
  if (new Date(match.expiresAt).getTime() < Date.now()) return null;
  await updateSettings({
    telegram: {
      ...appSettings.telegram,
      pendingPairings: appSettings.telegram.pendingPairings.filter(
        (pairing) => pairing.code !== match.code,
      ),
    },
  });
  return match;
}

/* ------------------------------------------------------------ bot updates */

export type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string; first_name?: string; username?: string };
    from?: { id: number; first_name?: string; username?: string; language_code?: string };
    text?: string;
  };
  callback_query?: { id: string; data?: string; message?: { chat: { id: number } } };
};

function localeOf(update: TelegramUpdate): Locale {
  const code = update.message?.from?.language_code ?? update.message?.from?.language_code;
  if (code?.startsWith("uz")) return "uz";
  if (code?.startsWith("ru")) return "ru";
  if (code?.startsWith("en")) return "en";
  return "uz";
}

async function reply(chatId: number, text: string) {
  await sendTelegramMessage(String(chatId), text);
}

/** Handles a single Telegram update: pairing, commands and help. */
export async function handleTelegramUpdate(update: TelegramUpdate): Promise<TelegramResult> {
  const appSettings = await getSettings();
  if (!appSettings.telegram.botToken) return { ok: false, error: "telegram_not_configured" };

  const message = update.message;
  const callback = update.callback_query;

  if (callback) {
    if (callback.message?.chat?.id) {
      await reply(callback.message.chat.id, "⏳ Tez orada qo'shiladi.");
    }
    return { ok: true };
  }

  if (!message?.text) return { ok: true };
  const chatId = message.chat.id;
  const locale = localeOf(update);
  const t = (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars);
  const [rawCommand, ...args] = message.text.trim().split(/\s+/);
  const command = rawCommand.toLowerCase().replace(/@.*$/, "");
  const argument = args[0];

  const linked = await db
    .select()
    .from(users)
    .where(eq(users.telegramChatId, String(chatId)))
    .limit(1);

  switch (command) {
    case "/start": {
      if (argument) {
        const pairing = await consumePairing(argument);
        if (!pairing) {
          await reply(
            chatId,
            "❌ Kod noto'g'ri yoki muddati tugagan.\nProfildagi yangi kodni oling.",
          );
          return { ok: true };
        }
        await db
          .update(users)
          .set({ telegramChatId: String(chatId), telegramEnabled: true })
          .where(eq(users.id, pairing.userId));
        await setBotCommands(appSettings.telegram.botToken);
        await reply(
          chatId,
          [
            `✅ <b>OpsDeckBook ulandi</b>`,
            "",
            `Endi insident alertlari va budilniklar shu chatga keladi.`,
            "",
            `<code>/status</code> — ochiq insidentlar`,
            `<code>/reminders</code> — budilniklarim`,
            `<code>/mute</code> — xabarlarni o'chirish`,
          ].join("\n"),
        );
        return { ok: true };
      }

      await reply(
        chatId,
        [
          "👋 <b>OpsDeckBook boti</b>",
          "",
          "Shaxsiy alertlarni olish uchun ilovada <b>Profil → Telegram</b> bo'limidan kod oling va uni shu chatga yuboring:",
          "",
          "<code>/start ODB-A1B2C3</code>",
        ].join("\n"),
      );
      return { ok: true };
    }

    case "/help": {
      await reply(
        chatId,
        [
          "<b>OpsDeckBook buyruqlari</b>",
          "",
          "<code>/start KOD</code> — akkauntni bog'lash",
          "<code>/status</code> — ochiq insidentlar",
          "<code>/reminders</code> — budilniklarim",
          "<code>/mute</code> · <code>/unmute</code> — xabarlarni boshqarish",
        ].join("\n"),
      );
      return { ok: true };
    }

    case "/status": {
      const open = await db
        .select({
          ref: incidents.ref,
          title: incidents.title,
          severity: incidents.severity,
          status: incidents.status,
          detectedAt: incidents.detectedAt,
          service: services.name,
        })
        .from(incidents)
        .leftJoin(services, eq(services.id, incidents.serviceId))
        .where(sql`${incidents.status} <> 'resolved'`)
        .orderBy(incidents.severity)
        .limit(8);

      if (open.length === 0) {
        await reply(chatId, `✅ ${t("st.allGood")}`);
        return { ok: true };
      }
      await reply(
        chatId,
        [
          `🚨 <b>${t("dash.openIncidents")}: ${open.length}</b>`,
          "",
          ...open.map(
            (incident) =>
              `• <b>${escapeHtml(incident.severity.toUpperCase())}</b> ${escapeHtml(incident.ref)} — ${escapeHtml(
                incident.title,
              )}${incident.service ? ` (${escapeHtml(incident.service)})` : ""}`,
          ),
        ].join("\n"),
      );
      return { ok: true };
    }

    case "/reminders": {
      if (!linked[0]) {
        await reply(chatId, "🔒 Avval akkauntni bog'lang: <code>/start KOD</code>");
        return { ok: true };
      }
      const rows = await db
        .select()
        .from(reminders)
        .where(and(eq(reminders.userId, linked[0].id), isNull(reminders.doneAt)))
        .orderBy(reminders.dueAt)
        .limit(10);
      if (rows.length === 0) {
        await reply(chatId, `ℹ️ ${t("rem.noReminders")}`);
        return { ok: true };
      }
      await reply(
        chatId,
        [
          `⏰ <b>${t("rem.title")}</b>`,
          "",
          ...rows.map(
            (reminder) =>
              `• ${escapeHtml(reminder.title)} — <code>${reminder.dueAt
                .toISOString()
                .slice(0, 16)
                .replace("T", " ")}</code> UTC`,
          ),
        ].join("\n"),
      );
      return { ok: true };
    }

    case "/mute":
    case "/unmute": {
      if (!linked[0]) {
        await reply(chatId, "🔒 Avval akkauntni bog'lang: <code>/start KOD</code>");
        return { ok: true };
      }
      const enabled = command === "/unmute";
      await db.update(users).set({ telegramEnabled: enabled }).where(eq(users.id, linked[0].id));
      await reply(chatId, enabled ? "🔔 Xabarlar yoqildi." : "🔇 Xabarlar o'chirildi.");
      return { ok: true };
    }

    default:
      await reply(chatId, "🤖 Buyruqlarni ko'rish uchun <code>/help</code> yuboring.");
      return { ok: true };
  }
}

/** Long-polling: used when the deployment has no public URL for a webhook. */
export async function pollTelegramUpdates(offset: number, token: string) {
  const result = await callApi<TelegramUpdate[]>(
    "getUpdates",
    { offset, timeout: 0, allowed_updates: ["message"], limit: 25 },
    token,
  );
  return result;
}

export async function telegramAudience(kind: "incident" | "reminder" | "oncall") {
  const rows = await db
    .select({ chatId: users.telegramChatId, enabled: users.telegramEnabled, locale: users.locale, id: users.id })
    .from(users)
    .where(and(eq(users.active, true), or(isNull(users.telegramEnabled), eq(users.telegramEnabled, true))));
  return rows.filter((row) => Boolean(row.chatId));
}

export async function pruneExpiredPairings() {
  const appSettings = await getSettings(true);
  const pending = appSettings.telegram.pendingPairings.filter(
    (pairing) => new Date(pairing.expiresAt).getTime() > Date.now(),
  );
  if (pending.length !== appSettings.telegram.pendingPairings.length) {
    await updateSettings({ telegram: { ...appSettings.telegram, pendingPairings: pending } });
  }
}

export function incidentDeclaredMessage(input: {
  ref: string;
  title: string;
  severity: string;
  commander: string;
  service?: string | null;
  impact?: string | null;
  url: string;
}) {
  return [
    `🚨 <b>${escapeHtml(input.severity.toUpperCase())} — ${escapeHtml(input.ref)}</b>`,
    `<b>${escapeHtml(input.title)}</b>`,
    input.service ? `Servis: ${escapeHtml(input.service)}` : null,
    `Komandir: ${escapeHtml(input.commander)}`,
    input.impact ? `Ta'sir: ${escapeHtml(input.impact)}` : null,
    `—\n${escapeHtml(input.url)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function incidentEscalationMessage(input: {
  ref: string;
  title: string;
  severity: string;
  openFor: string;
  commander?: string | null;
  url: string;
}) {
  return [
    `⏱ <b>Eskalatsiya — ${escapeHtml(input.severity.toUpperCase())} ${escapeHtml(input.ref)}</b>`,
    `<b>${escapeHtml(input.title)}</b> hali ${escapeHtml(input.openFor)} davomida ochiq.`,
    input.commander ? `Komandir: ${escapeHtml(input.commander)}` : "Komandir tayinlanmagan.",
    `—\n${escapeHtml(input.url)}`,
  ].join("\n");
}

export function incidentResolvedMessage(input: {
  ref: string;
  title: string;
  duration: string;
  url: string;
}) {
  return [
    `✅ <b>${escapeHtml(input.ref)} yopildi</b>`,
    escapeHtml(input.title),
    `Davomiyligi: ${escapeHtml(input.duration)}`,
    `—\n${escapeHtml(input.url)}`,
  ].join("\n");
}

export function reminderMessage(input: {
  title: string;
  notes?: string | null;
  dueAt: Date;
  url: string;
}) {
  return [
    `⏰ <b>Budilnik: ${escapeHtml(input.title)}</b>`,
    `Vaqti keldi: ${input.dueAt.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    input.notes ? escapeHtml(input.notes) : null,
    `—\n${escapeHtml(input.url)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function oncallHandoverMessage(input: {
  name: string;
  rotation: string;
  service?: string | null;
  endsAt: Date;
  url: string;
}) {
  return [
    `🔔 <b>Navbatchilik boshlandi</b>`,
    `${escapeHtml(input.name)} — ${escapeHtml(input.rotation)}${input.service ? ` · ${escapeHtml(input.service)}` : ""}`,
    `Tugashi: ${input.endsAt.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    `—\n${escapeHtml(input.url)}`,
  ].join("\n");
}

export { inArray };
