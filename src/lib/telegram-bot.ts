import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { alerts, documents, files, incidents, reminders, services, tasks, users } from "@/db/schema";
import { baseUrl } from "@/lib/base-url";
import { MAX_FILE_BYTES } from "@/lib/knowledge/options";
import { noteTitle } from "@/lib/markdown";
import { acknowledgeAlert } from "@/lib/ops/alert-state";
import { onCallNow } from "@/lib/ops/oncall-store";
import { alertText } from "@/lib/ops/service-board";
import { searchEverything } from "@/lib/ops/search";
import { createTask, finishTask } from "@/lib/ops/tasks";
import { taskSchema } from "@/lib/ops/validation";
import { getMatrix, hasPermission } from "@/lib/rbac";
import type { SectionKey } from "@/lib/sections";
import { getSettings, sectionsFor, updateSettings } from "@/lib/settings";
import { answerButton, COMMANDS, downloadTelegramFile, escapeHtml, removeButtons, sayIn, sendTelegramMessage, type Say, type TelegramResult, type TelegramUpdate } from "@/lib/telegram";
import { formatInZone } from "@/lib/time";
import { fileType } from "@/lib/uploads";

/** What the bot answers to. Sending alerts out lives in `telegram.ts`. */

const PAIRING_TTL_MS = 30 * 60_000;

/** One-time code that ties a Telegram chat to a console account. */
export async function createPairing(userId: number) {
  const { telegram } = await getSettings(true);
  const code = `ODB-${randomBytes(5).toString("hex").toUpperCase()}`;
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS).toISOString();
  const pending = telegram.pendingPairings.filter((pairing) => new Date(pairing.expiresAt).getTime() > Date.now() && pairing.userId !== userId);
  await updateSettings({ telegram: { ...telegram, pendingPairings: [...pending, { userId, code, expiresAt }] } });
  return { code, expiresAt };
}

async function consumePairing(code: string) {
  const { telegram } = await getSettings(true);
  const match = telegram.pendingPairings.find((pairing) => pairing.code === code.toUpperCase());
  if (!match || new Date(match.expiresAt).getTime() < Date.now()) return null;
  await updateSettings({ telegram: { ...telegram, pendingPairings: telegram.pendingPairings.filter((pairing) => pairing.code !== match.code) } });
  return match;
}

async function memberByChat(id: number) {
  const [member] = await db
    .select({ id: users.id, name: users.name, role: users.role, locale: users.locale, timezone: users.timezone })
    .from(users)
    .where(and(eq(users.active, true), eq(users.telegramChatId, String(id))))
    .limit(1);
  return member;
}

type Member = NonNullable<Awaited<ReturnType<typeof memberByChat>>>;

async function allowed(member: Member, section: SectionKey, permission?: string) {
  await getMatrix();
  return (await sectionsFor(member.role)).has(section) && (!permission || hasPermission(member.role, permission));
}

/**
 * A button under a message. It may sit in a group chat, so the presser is
 * identified by their own Telegram id (equal to the id of their private chat
 * with the bot), never by the chat the message was posted in.
 */
async function handleButton(callback: NonNullable<TelegramUpdate["callback_query"]>, token: string): Promise<string> {
  const member = callback.from ? await memberByChat(callback.from.id) : undefined;
  const say = sayIn(member?.locale ?? callback.from?.language_code?.slice(0, 2));
  const [, action, rest] = /^(ack|done|save):(\w+)$/.exec(callback.data ?? "") ?? [];
  if (!action || !rest) return say("tg.unknownButton");
  if (!member) return say("tg.notLinked");
  const { message } = callback;
  let answer: string;

  if (action === "save") {
    // The bot answered the person's own message, so the text comes back with the button.
    const text = message?.reply_to_message?.text?.trim();
    if (!text) return say("tg.unknownButton");
    answer = rest === "task" ? await saveTask(member, text, say) : await saveNote(member, text, say);
  } else if (action === "done") {
    if (!(await allowed(member, "tasks", "task:manage"))) return say("tg.noRight");
    answer = say((await finishTask(Number(rest), member)) ? "tg.taskDone" : "tg.taskGone");
  } else {
    if (!(await allowed(member, "alerts", "alert:manage"))) return say("tg.noPermission");
    answer = say((await acknowledgeAlert(Number(rest), member)) ? "tg.acked" : "tg.alreadyHandled");
  }
  if (message) await removeButtons(message.chat.id, message.message_id, token);
  // The little pop-up over a button shows 200 characters at most.
  return answer.replace(/<[^>]+>/g, "").slice(0, 200);
}

/* --------------------------------------------------- writing from a phone */

/** The first line is the title, the rest is the description. */
async function saveTask(member: Member, text: string, say: Say): Promise<string> {
  if (!(await allowed(member, "tasks", "task:manage"))) return say("tg.noRight");
  const [first = "", ...rest] = text.split("\n");
  const input = taskSchema.safeParse({ title: first.trim().slice(0, 200), description: rest.join("\n").trim().slice(0, 10_000), assigneeId: member.id });
  if (!input.success) return say("tg.taskUsage");
  const task = await createTask(member, input.data);
  return say("tg.taskSaved", { ref: escapeHtml(task.ref), title: escapeHtml(task.title) });
}

async function saveNote(member: Member, text: string, say: Say): Promise<string> {
  if (!(await allowed(member, "notes", "note:write"))) return say("tg.noRight");
  const body = text.trim();
  if (!body) return say("tg.noteUsage");
  const [note] = await db
    .insert(documents)
    .values({ kind: "note", title: noteTitle(body), body, ownerId: member.id, ownerName: member.name, updatedByName: member.name })
    .returning({ id: documents.id });
  return `${say("tg.noteSaved")}\n${escapeHtml(`${baseUrl()}/notes/${note!.id}`)}`;
}

/** A photo of a screen or a whiteboard becomes a note with the picture in it. */
async function savePicture(member: Member, message: NonNullable<TelegramUpdate["message"]>, token: string, say: Say): Promise<string> {
  if (!(await allowed(member, "notes", "note:write"))) return say("tg.noRight");
  const photo = message.photo?.at(-1);
  const sent = photo ?? message.document;
  const data = sent ? await downloadTelegramFile(sent.file_id, MAX_FILE_BYTES, token) : null;
  if (!data) return say("tg.fileFailed", { size: MAX_FILE_BYTES / 1024 / 1024 });
  const mimeType = fileType(data, message.document?.mime_type ?? "");
  const name = message.document?.file_name?.slice(0, 200) ?? `telegram-${message.message_id}.jpg`;
  const [file] = await db
    .insert(files)
    .values({ key: randomUUID(), name, mimeType, size: data.byteLength, data, ownerId: member.id, ownerName: member.name })
    .returning({ key: files.key });
  const size = photo?.width && photo.height ? `#${photo.width}x${photo.height}` : "";
  const label = name.replace(/[[\]()]/g, " ").trim();
  return saveNote(member, `${message.caption ?? name}\n\n${mimeType.startsWith("image/") ? "!" : ""}[${label}](/api/files/${file!.key}${size})`, say);
}

/* --------------------------------------------------------------- commands */

type Command = (typeof COMMANDS)[number];
/** Commands of a closed section are neither listed nor answered. */
const COMMAND_SECTION: Partial<Record<Command, SectionKey>> = { task: "tasks", tasks: "tasks", note: "notes", reminders: "reminders", alerts: "alerts", status: "incidents", oncall: "oncall" };

export async function handleTelegramUpdate(update: TelegramUpdate): Promise<TelegramResult> {
  const { botToken } = (await getSettings()).telegram;
  if (!botToken) return { ok: false, error: "Telegram bot token is not configured" };
  if (update.callback_query) return answerButton(update.callback_query.id, await handleButton(update.callback_query, botToken), botToken);

  const message = update.message;
  // In groups the bot only posts alerts; answering every message would be noise.
  if (!message || message.chat.type !== "private") return { ok: true };
  const text = message.text?.trim() ?? "";
  const chat = String(message.chat.id);
  const [rawCommand = ""] = text.split(/\s+/, 1);
  const command = rawCommand.toLowerCase().replace(/@.*$/, "");
  const argument = text.slice(rawCommand.length).trim();

  const member = await memberByChat(message.chat.id);
  const say = sayIn(member?.locale ?? message.from?.language_code?.slice(0, 2));

  if (command === "/start" && argument) {
    const pairing = await consumePairing(argument);
    if (!pairing) return sendTelegramMessage(chat, say("tg.badCode"));
    // One chat belongs to one account, otherwise "acknowledge" could not tell who pressed it.
    await db.update(users).set({ telegramChatId: null, telegramEnabled: false }).where(and(eq(users.telegramChatId, chat), ne(users.id, pairing.userId)));
    const [linked] = await db.update(users).set({ telegramChatId: chat, telegramEnabled: true }).where(eq(users.id, pairing.userId)).returning({ locale: users.locale });
    const own = sayIn(linked?.locale);
    return sendTelegramMessage(chat, `<b>${own("tg.linked")}</b>\n${own("tg.linkedHint")}`);
  }

  // Everything below reads or writes the workspace, so it is for linked members only.
  if (!member) return sendTelegramMessage(chat, say("tg.howToLink"));
  if (message.photo || message.document) return sendTelegramMessage(chat, await savePicture(member, message, botToken, say));
  if (!text) return { ok: true };

  const open = await sectionsFor(member.role);
  const known = COMMANDS.filter((name) => !COMMAND_SECTION[name] || open.has(COMMAND_SECTION[name]));
  if (!command.startsWith("/")) {
    // Plain text is usually a thought on the go: ask once what it should become.
    const buttons = [...(open.has("notes") ? [{ text: say("tg.asNote"), data: "save:note" }] : []), ...(open.has("tasks") ? [{ text: say("tg.asTask"), data: "save:task" }] : [])];
    if (buttons.length > 0) return sendTelegramMessage(chat, say("tg.whatIsIt"), { buttons, replyTo: message.message_id });
  }
  const help = () => sendTelegramMessage(chat, known.map((name) => `/${name}: ${say(`tg.cmd.${name}`)}`).join("\n"));
  if (!known.some((name) => `/${name}` === command)) return help();

  switch (command) {
    case "/task":
      return sendTelegramMessage(chat, argument ? await saveTask(member, argument, say) : say("tg.taskUsage"));
    case "/note":
      return sendTelegramMessage(chat, argument ? await saveNote(member, argument, say) : say("tg.noteUsage"));
    case "/tasks": {
      const mine = await db
        .select({ id: tasks.id, ref: tasks.ref, title: tasks.title, priority: tasks.priority, dueAt: tasks.dueAt })
        .from(tasks)
        .where(and(eq(tasks.assigneeId, member.id), ne(tasks.status, "done")))
        .orderBy(tasks.priority, sql`${tasks.dueAt} asc nulls last`)
        .limit(5);
      if (mine.length === 0) return sendTelegramMessage(chat, say("tg.noTasks"));
      // One message per task, because each of them carries its own button.
      let last: TelegramResult = { ok: true };
      for (const task of mine) last = await sendTelegramMessage(chat, `<b>${escapeHtml(task.ref)}</b> ${escapeHtml(task.title)}${task.dueAt ? `\n${say("tg.taskDue", { time: formatInZone(task.dueAt, member.timezone) })}` : ""}`, { buttons: [{ text: say("tg.markDone"), data: `done:${task.id}` }] });
      return last;
    }
    case "/find": {
      if (argument.length < 2) return sendTelegramMessage(chat, say("tg.findUsage"));
      const hits = (await searchEverything(argument, { userId: member.id, open })).slice(0, 10);
      return sendTelegramMessage(chat, hits.length === 0 ? say("common.noResults") : hits.map((hit) => `${say(`cmd.kind.${hit.kind}`)}: <a href="${escapeHtml(`${baseUrl()}${hit.href}`)}">${escapeHtml(hit.title)}</a>`).join("\n"));
    }
    case "/status": {
      const open = await db
        .select({ ref: incidents.ref, title: incidents.title, severity: incidents.severity, service: services.name })
        .from(incidents)
        .leftJoin(services, eq(services.id, incidents.serviceId))
        .where(ne(incidents.status, "resolved"))
        .orderBy(incidents.severity, desc(incidents.detectedAt))
        .limit(8);
      return sendTelegramMessage(
        chat,
        open.length === 0
          ? say("deck.noIncidents")
          : [`<b>${say("deck.openIncidents")}</b>`, ...open.map((row) => `${row.severity.toUpperCase()} ${escapeHtml(row.ref)}: ${escapeHtml(row.title)}${row.service ? ` (${escapeHtml(row.service)})` : ""}`)].join("\n"),
      );
    }
    case "/alerts": {
      const live = await db
        .select({ title: alerts.title, source: alerts.source, severity: alerts.severity, status: alerts.status })
        .from(alerts)
        .where(inArray(alerts.status, ["firing", "acknowledged"]))
        .orderBy(alerts.status, alerts.severity, desc(alerts.createdAt))
        .limit(10);
      return sendTelegramMessage(chat, live.length === 0 ? say("al.allClear") : live.map((row) => `<b>${say(`al.sev.${row.severity}`)}</b> ${escapeHtml(alertText(row.title, row.source, member.locale, say))} (${say(`al.status.${row.status}`).toLowerCase()})`).join("\n"));
    }
    case "/oncall": {
      const duty = await onCallNow();
      const names = new Map((await db.select({ id: users.id, name: users.name }).from(users)).map((row) => [row.id, row.name]));
      return sendTelegramMessage(
        chat,
        duty.length === 0 ? say("oc.none") : duty.map(({ schedule, current }) => `<b>${escapeHtml(schedule.name)}</b>: ${current ? `${escapeHtml(names.get(current.userId) ?? "")}, ${say("oc.until", { time: formatInZone(current.end, member.timezone, "datetime", member.locale) })}` : say("oc.nobody")}`).join("\n"),
      );
    }
    case "/reminders": {
      const rows = await db
        .select({ title: reminders.title, dueAt: reminders.dueAt })
        .from(reminders)
        .where(and(eq(reminders.userId, member.id), isNull(reminders.doneAt)))
        .orderBy(reminders.dueAt)
        .limit(10);
      return sendTelegramMessage(chat, rows.length === 0 ? say("rem.none") : rows.map((row) => `${formatInZone(row.dueAt, member.timezone)}  ${escapeHtml(row.title)}`).join("\n"));
    }
    case "/mute":
    case "/unmute": {
      const enabled = command === "/unmute";
      await db.update(users).set({ telegramEnabled: enabled }).where(eq(users.id, member.id));
      return sendTelegramMessage(chat, say(enabled ? "tg.unmuted" : "tg.muted"));
    }
    default:
      return help();
  }
}
