import { json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getSettings, updateSettings } from "@/lib/settings";
import {
  deleteWebhook,
  getBotInfo,
  getWebhookInfo,
  sendTelegramMessage,
  setBotCommands,
  setWebhook,
} from "@/lib/telegram";
import { telegramAudienceCount } from "@/lib/scheduler";
import { newToken } from "@/lib/security";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user }) => {
  if (!hasPermission(user.role, "integrations:manage")) {
    return json({ error: "Insufficient permissions" }, 403);
  }
  const appSettings = await getSettings(true);
  const token = appSettings.telegram.botToken;

  const flags = {
    alertOnDeclare: appSettings.telegram.alertOnDeclare,
    alertOnResolve: appSettings.telegram.alertOnResolve,
    alertOnReminders: appSettings.telegram.alertOnReminders,
    alertOnOncall: appSettings.telegram.alertOnOncall,
    alertOnEscalation: appSettings.telegram.alertOnEscalation,
  };

  if (!token) {
    return json({
      configured: false,
      bot: null,
      webhook: null,
      audience: 0,
      polling: appSettings.telegram.pollingEnabled,
      flags,
      slaSev1Minutes: appSettings.slaSev1Minutes,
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
    defaultChatId: appSettings.telegram.defaultChatId,
    flags,
    slaSev1Minutes: appSettings.slaSev1Minutes,
  });
});

export const POST = withWriter(async ({ user, request }) => {
  if (!hasPermission(user.role, "integrations:manage")) {
    return json({ error: "Insufficient permissions" }, 403);
  }

  const input = await readBody(
    request,
    z.object({
      action: z.enum(["set-webhook", "delete-webhook", "set-commands", "test", "toggle-polling"]),
      url: z.string().url().optional(),
    }),
  );

  const appSettings = await getSettings(true);
  const token = appSettings.telegram.botToken;
  if (!token) return json({ error: "telegram_not_configured" }, 422);

  if (input.action === "set-webhook") {
    if (!input.url) return json({ error: "Webhook URL is required" }, 422);
    const secret =
      appSettings.telegram.webhookSecret || (await newToken(16)).slice(0, 24);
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
    return json({ ok: true, secret });
  }

  if (input.action === "delete-webhook") {
    const result = await deleteWebhook(token);
    await updateSettings({ telegram: { ...appSettings.telegram, webhookSecret: "", pollingEnabled: true } });
    return json(result.ok ? { ok: true } : { error: result.error }, result.ok ? 200 : 422);
  }

  if (input.action === "set-commands") {
    const result = await setBotCommands(token);
    return json(result.ok ? { ok: true } : { error: result.error }, result.ok ? 200 : 422);
  }

  if (input.action === "toggle-polling") {
    const next = !appSettings.telegram.pollingEnabled;
    await updateSettings({ telegram: { ...appSettings.telegram, pollingEnabled: next } });
    return json({ ok: true, polling: next });
  }

  // test delivery to the default chat
  const result = await sendTelegramMessage(
    appSettings.telegram.defaultChatId,
    "🔔 <b>OpsDeckBook</b> — test xabari. Telegram alerting ishlamoqda.",
  );
  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "tested",
    entity: "settings",
    entityId: null,
    summary: result.ok ? "sent a Telegram test message" : `Telegram test failed: ${result.error}`,
  });
  return json(result.ok ? { ok: true } : { error: result.error }, result.ok ? 200 : 422);
});
