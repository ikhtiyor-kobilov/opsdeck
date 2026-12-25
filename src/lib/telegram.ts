import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { users, type User } from "@/db/schema";
import { DEFAULT_LOCALE, isLocale, translate } from "@/lib/dictionaries";
import { readPreferences, type TelegramKind } from "@/lib/preferences";
import { getSettings, sectionsFor } from "@/lib/settings";
import type { SectionKey } from "@/lib/sections";
import { formatInZone } from "@/lib/time";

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

export const COMMANDS = ["task", "tasks", "note", "find", "reminders", "alerts", "status", "oncall", "mute", "unmute", "help"] as const;

/** Telegram picks the list by the language of the reader's app; the one without a code is the fallback. */
export async function setBotCommands(token: string) {
  for (const locale of [undefined, "en", "ru"] as const) {
    await callApi("setMyCommands", { commands: COMMANDS.map((command) => ({ command, description: translate(locale ?? DEFAULT_LOCALE, `tg.cmd.${command}`) })), ...(locale ? { language_code: locale } : {}) }, token);
  }
}

export type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string; first_name?: string; username?: string };
    from?: { id: number; first_name?: string; username?: string; language_code?: string };
    text?: string;
    caption?: string;
    /** The same picture in several sizes, the largest last. */
    photo?: { file_id: string; file_size?: number; width?: number; height?: number }[];
    document?: { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
  };
  callback_query?: { id: string; data?: string; from?: { id: number; language_code?: string }; message?: { message_id: number; chat: { id: number; type?: string }; reply_to_message?: { text?: string } } };
};

export async function answerButton(id: string, text: string, token: string) {
  return callApi<undefined>("answerCallbackQuery", { callback_query_id: id, text }, token);
}

/** A button that has done its job is taken off, so nobody wonders whether it still has to be pressed. */
export async function removeButtons(chatId: number, messageId: number, token: string) {
  return callApi<unknown>("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }, token);
}

/** A picture or document somebody sent to the bot. Null when it is too large or cannot be fetched. */
export async function downloadTelegramFile(fileId: string, limit: number, token: string): Promise<Buffer<ArrayBuffer> | null> {
  const info = await callApi<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId }, token);
  if (!info.ok || !info.data?.file_path || (info.data.file_size ?? 0) > limit) return null;
  try {
    const response = await fetch(`${TELEGRAM_API}/file/bot${token}/${info.data.file_path}`, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) return null;
    const data = Buffer.from(await response.arrayBuffer());
    return data.byteLength > 0 && data.byteLength <= limit ? data : null;
  } catch {
    return null;
  }
}

/** Long-polling: used when the deployment has no public URL for a webhook. */
export async function pollTelegramUpdates(offset: number, token: string) {
  const result = await callApi<TelegramUpdate[]>(
    "getUpdates",
    { offset, timeout: 0, allowed_updates: ["message", "callback_query"], limit: 25 },
    token,
  );
  return result;
}

/* --------------------------------------------------------------- messaging */

export type TelegramButton = { text: string } & ({ data: string } | { url: string });

export async function sendTelegramMessage(
  chatId: string,
  html: string,
  options: { silent?: boolean; buttons?: TelegramButton[]; replyTo?: number } = {},
): Promise<TelegramResult> {
  const appSettings = await getSettings();
  if (!appSettings.telegram.botToken) return { ok: false, error: "Telegram bot token is not configured" };
  if (!chatId) return { ok: false, error: "No chat id to send to" };
  return callApi("sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    disable_notification: options.silent ?? false,
    ...(options.replyTo ? { reply_parameters: { message_id: options.replyTo, allow_sending_without_reply: true } } : {}),
    ...(options.buttons?.length
      ? {
          reply_markup: {
            inline_keyboard: [
              options.buttons.map((button) =>
                "url" in button ? { text: button.text, url: button.url } : { text: button.text, callback_data: button.data },
              ),
            ],
          },
        }
      : {}),
  }, appSettings.telegram.botToken);
}

/** Text lookup in the language of whoever reads the message. */
export type Say = (key: string, vars?: Record<string, string | number>) => string;
export const sayIn = (locale: string | null | undefined): Say => {
  const known = isLocale(locale) ? locale : DEFAULT_LOCALE;
  return (key, vars) => translate(known, key, vars);
};

/** What each kind of message is about; a closed section sends nothing either. */
const KIND_SECTION = { alerts: "alerts", incidents: "incidents", tasks: "tasks", reminders: "reminders" } as const satisfies Record<TelegramKind, SectionKey>;

type Reader = Pick<User, "role" | "telegramChatId" | "telegramEnabled" | "preferences">;

/** Linked, not muted, interested in this kind, and allowed to see what it is about. */
export async function wantsTelegram(user: Reader, kind: TelegramKind): Promise<boolean> {
  if (!user.telegramChatId || user.telegramEnabled === false) return false;
  return readPreferences(user.preferences).telegram[kind] && (await sectionsFor(user.role)).has(KIND_SECTION[kind]);
}

/** Every member with a linked chat, or only those who want one kind of message. */
export async function telegramAudience(kind?: TelegramKind) {
  const linked = await db
    .select({ id: users.id, role: users.role, telegramChatId: users.telegramChatId, telegramEnabled: users.telegramEnabled, preferences: users.preferences, locale: users.locale })
    .from(users)
    .where(and(eq(users.active, true), eq(users.telegramEnabled, true), isNotNull(users.telegramChatId)));
  const wanted = await Promise.all(linked.map((user) => !kind || wantsTelegram(user, kind)));
  return linked.filter((_, index) => wanted[index]).map((user) => ({ id: user.id, chatId: user.telegramChatId!, locale: user.locale }));
}

/** Default chat plus every member who linked their own; each chat gets it once, in its own language. */
export async function broadcastTelegram(kind: TelegramKind, compose: (say: Say) => string, buttons?: (say: Say) => TelegramButton[]) {
  const { telegram } = await getSettings();
  if (!telegram.botToken) return;
  const chats = new Map<string, string | null>();
  if (telegram.defaultChatId) chats.set(telegram.defaultChatId, null);
  for (const member of await telegramAudience(kind)) chats.set(member.chatId, member.locale);
  await Promise.all(
    [...chats].map(([chat, locale]) => {
      const say = sayIn(locale);
      return sendTelegramMessage(chat, compose(say), { buttons: buttons?.(say) });
    }),
  );
}

export function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* ---------------------------------------------------------------- messages */

const lines = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join("\n");

export function incidentDeclaredMessage(say: Say, input: { ref: string; title: string; severity: string; commander: string; service?: string | null; impact?: string | null; url: string }) {
  return lines(
    `<b>${escapeHtml(input.severity.toUpperCase())} ${escapeHtml(input.ref)}</b>`,
    `<b>${escapeHtml(input.title)}</b>`,
    input.service && `${say("common.service")}: ${escapeHtml(input.service)}`,
    `${say("inc.commander")}: ${escapeHtml(input.commander)}`,
    input.impact && `${say("inc.impact")}: ${escapeHtml(input.impact)}`,
    escapeHtml(input.url),
  );
}

export function incidentEscalationMessage(say: Say, input: { ref: string; title: string; severity: string; openFor: string; commander?: string | null; url: string }) {
  return lines(
    `<b>${say("tg.stillOpen", { ref: escapeHtml(input.ref), severity: escapeHtml(input.severity.toUpperCase()), duration: escapeHtml(input.openFor) })}</b>`,
    escapeHtml(input.title),
    input.commander ? `${say("inc.commander")}: ${escapeHtml(input.commander)}` : say("tg.noCommander"),
    escapeHtml(input.url),
  );
}

export function incidentResolvedMessage(say: Say, input: { ref: string; title: string; duration: string; url: string }) {
  return lines(`<b>${say("tg.resolved", { ref: escapeHtml(input.ref) })}</b>`, escapeHtml(input.title), say("tg.lasted", { duration: escapeHtml(input.duration) }), escapeHtml(input.url));
}

export function reminderMessage(say: Say, input: { title: string; notes?: string | null; dueAt: Date; timeZone: string; url: string }) {
  return lines(`<b>${escapeHtml(input.title)}</b>`, say("tg.reminderDue", { time: formatInZone(input.dueAt, input.timeZone) }), input.notes && escapeHtml(input.notes), escapeHtml(input.url));
}

export function taskMessage(say: Say, input: { headline: string; title: string; dueAt: Date | null; timeZone: string; url: string }) {
  return lines(`<b>${escapeHtml(input.headline)}</b>`, escapeHtml(input.title), input.dueAt && say("tg.taskDue", { time: formatInZone(input.dueAt, input.timeZone) }), escapeHtml(input.url));
}
