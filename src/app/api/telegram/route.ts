import { json, readBody, withPermission } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { getSettings, updateSettings } from "@/lib/settings";
import {
  deleteWebhook,
  getBotInfo,
  getWebhookInfo,
  setBotCommands,
  setWebhook,
  telegramAudienceCount,
} from "@/lib/telegram";
import { newToken } from "@/lib/security";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const GET = withPermission("integrations:manage", async () => {
  const appSettings = await getSettings(true);
  const token = appSettings.telegram.botToken;

  const flags = {
    alertOnReminders: appSettings.telegram.alertOnReminders,
    alertOnTasks: appSettings.telegram.alertOnTasks,
  };

  if (!token) {
    return json({
      configured: false,
      bot: null,
      webhook: null,
      audience: 0,
      polling: appSettings.telegram.pollingEnabled,
      flags,
    });
  }

  const [bot, webhook] = await Promise.all([getBotInfo(token), getWebhookInfo(token)]);
  const audience = await telegramAudienceCount();

  return json({
    configured: true,
    bot: bot.ok ? bot.data ?? null : null,
    botError: bot.ok ? null : bot.error,
    webhook: webhook.ok ? webhook.data ?? null : null,
    webhookError: webhook.ok ? null : webhook.error,
    audience,
    polling: appSettings.telegram.pollingEnabled,
    flags,
  });
});

export const POST = withPermission("integrations:manage", async ({ user, request }) => {
  const input = await readBody(
    request,
    z.object({
      action: z.enum(["set-webhook", "delete-webhook"]),
      url: z.string().url().optional(),
    }),
  );

  const appSettings = await getSettings(true);
  const token = appSettings.telegram.botToken;
  if (!token) return json({ error: "Telegram bot token is not configured" }, 422);

  if (input.action === "set-webhook") {
    if (!input.url) return json({ error: "Webhook URL is required" }, 422);
    const secret =
      appSettings.telegram.webhookSecret || newToken(16).slice(0, 24);
    const result = await setWebhook(`${input.url.replace(/\/$/, "")}/api/telegram/webhook`, secret, token);
    if (!result.ok) return json({ error: result.error }, 422);
    await updateSettings({
      telegram: { ...appSettings.telegram, webhookSecret: secret, pollingEnabled: false },
    });
    await setBotCommands(token);
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: "updated",
      entity: "settings",
      entityId: null,
      summary: "registered the Telegram webhook",
    });
    return json({ ok: true });
  }

  const result = await deleteWebhook(token);
  await updateSettings({ telegram: { ...appSettings.telegram, webhookSecret: "", pollingEnabled: true } });
  return json(result.ok ? { ok: true } : { error: result.error }, result.ok ? 200 : 422);
});
