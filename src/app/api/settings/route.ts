import { json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getSettings, updateSettings, type AppSettings } from "@/lib/settings";
import { sendTelegramToDefaultChat } from "@/lib/telegram";
import { z } from "zod";

export const dynamic = "force-dynamic";

const settingsSchema = z.object({
  telegram: z
    .object({
      botToken: z.string().max(200).optional(),
      defaultChatId: z.string().max(64).optional(),
      alertOnDeclare: z.boolean().optional(),
      alertOnResolve: z.boolean().optional(),
      alertOnReminders: z.boolean().optional(),
      alertOnOncall: z.boolean().optional(),
      alertOnEscalation: z.boolean().optional(),
      pollingEnabled: z.boolean().optional(),
    })
    .optional(),
  slaSev1Minutes: z.number().int().min(5).max(240).optional(),
});

function mask(settings: AppSettings) {
  return {
    ...settings,
    telegram: {
      ...settings.telegram,
      botToken: settings.telegram.botToken
        ? `${settings.telegram.botToken.slice(0, 8)}••••${settings.telegram.botToken.slice(-4)}`
        : "",
      webhookSecret: settings.telegram.webhookSecret ? "configured" : "",
      pendingPairings: settings.telegram.pendingPairings.map((pairing) => ({
        ...pairing,
        code: `${pairing.code.slice(0, 2)}•••`,
      })),
    },
  };
}

export const GET = withAuth(async ({ user }) => {
  if (!hasPermission(user.role, "integrations:manage")) {
    return json({ error: "Insufficient permissions" }, 403);
  }
  const appSettings = await getSettings(true);
  return json({ settings: mask(appSettings) });
});

export const PATCH = withWriter(async ({ user, request }) => {
  if (!hasPermission(user.role, "integrations:manage")) {
    return json({ error: "Insufficient permissions" }, 403);
  }

  const input = await readBody(request, settingsSchema);
  const current = await getSettings(true);
  const incoming = input.telegram ?? {};

  // an empty token string means "keep the stored one" — the UI sends a mask
  const botToken =
    incoming.botToken === undefined || incoming.botToken === ""
      ? current.telegram.botToken
      : incoming.botToken.includes("••")
        ? current.telegram.botToken
        : incoming.botToken;

  const next = await updateSettings({
    ...(input.slaSev1Minutes !== undefined ? { slaSev1Minutes: input.slaSev1Minutes } : {}),
    telegram: {
      ...current.telegram,
      ...incoming,
      botToken,
    },
  });

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "updated",
    entity: "settings",
    entityId: null,
    summary: incoming.botToken
      ? "updated the Telegram alerting credentials"
      : "updated alerting settings",
  });

  return json({ settings: mask(next) });
});

export const PUT = withWriter(async ({ user }) => {
  if (!hasPermission(user.role, "integrations:manage")) {
    return json({ error: "Insufficient permissions" }, 403);
  }
  const appSettings = await getSettings(true);
  if (!appSettings.telegram.botToken) {
    return json({ error: "Telegram bot token is not configured" }, 422);
  }
  const result = await sendTelegramToDefaultChat(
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
  return json(result, result.ok ? 200 : 422);
});
