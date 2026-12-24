import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { apiError, json, readBody, withAuth } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { escapeHtml, getBotInfo, sendTelegramMessage } from "@/lib/telegram";
import { createPairing } from "@/lib/telegram-bot";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user }) => {
  const rows = await db
    .select({
      telegramChatId: users.telegramChatId,
      telegramEnabled: users.telegramEnabled,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  return json({
    linked: Boolean(rows[0]?.telegramChatId),
    chatId: rows[0]?.telegramChatId ?? null,
    enabled: rows[0]?.telegramEnabled ?? false,
  });
});

export const POST = withAuth(async ({ user, request }) => {
  const input = await readBody(
    request,
    z.object({
      action: z.enum(["pair-code", "unlink", "mute", "unmute", "test"]),
    }),
  );

  if (input.action === "pair-code") {
    const { botToken } = (await getSettings()).telegram;
    if (!botToken) return apiError("Telegram bot token is not configured", 422);
    const [pairing, bot] = await Promise.all([createPairing(user.id), getBotInfo(botToken)]);
    // The link opens the bot with the code already filled in.
    return json({ ...pairing, link: bot.ok && bot.data ? `https://t.me/${bot.data.username}?start=${pairing.code}` : null });
  }

  if (input.action === "unlink") {
    await db
      .update(users)
      .set({ telegramChatId: null, telegramEnabled: false })
      .where(eq(users.id, user.id));
    return json({ ok: true, linked: false });
  }

  if (input.action === "mute" || input.action === "unmute") {
    await db
      .update(users)
      .set({ telegramEnabled: input.action === "unmute" })
      .where(eq(users.id, user.id));
    return json({ ok: true, enabled: input.action === "unmute" });
  }

  // test message to the user's own chat
  const rows = await db
    .select({ telegramChatId: users.telegramChatId })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  const chatId = rows[0]?.telegramChatId;
  if (!chatId) return json({ error: "Telegram not linked yet" }, 422);

  const result = await sendTelegramMessage(
    chatId,
    `<b>OpsDeckBook</b>\n${escapeHtml(user.name)} ✓`,
  );
  return json(result.ok ? { ok: true } : { error: result.error }, result.ok ? 200 : 422);
});
