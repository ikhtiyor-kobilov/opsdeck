import { apiError, json, readBody, withAuth } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { background } from "@/lib/background";
import { setBotCommands } from "@/lib/telegram";
import { EFFECTS } from "@/lib/preferences";
import { hasPermission } from "@/lib/rbac";
import { SECTION_KEYS, SECTION_ROLES } from "@/lib/sections";
import { getSettings, updateSettings, type AppSettings } from "@/lib/settings";
import { z } from "zod";

export const dynamic = "force-dynamic";

const settingsSchema = z.object({
  telegram: z
    .object({
      botToken: z.string().max(200).nullable().optional(),
      defaultChatId: z.string().max(64).optional(),
      alertOnDeclare: z.boolean().optional(),
      alertOnResolve: z.boolean().optional(),
      alertOnReminders: z.boolean().optional(),
      alertOnEscalation: z.boolean().optional(),
      alertOnTasks: z.boolean().optional(),
      pollingEnabled: z.boolean().optional(),
    })
    .optional(),
  statusPagePublic: z.boolean().optional(),
  slaSev1Minutes: z.number().int().min(5).max(240).optional(),
  workspaceName: z.string().trim().max(40).optional(),
  effects: z.enum(EFFECTS).optional(),
  sections: z.partialRecord(z.enum(SECTION_KEYS), z.array(z.enum(SECTION_ROLES))).optional(),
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
  if (!["integrations:manage", "workspace:manage"].some((permission) => hasPermission(user.role, permission))) return apiError("Insufficient permissions", 403);
  return json({ settings: mask(await getSettings(true)) });
});

export const PATCH = withAuth(async ({ user, request }) => {
  const { telegram, ...workspace } = await readBody(request, settingsSchema);
  // Two areas, two permissions: whoever connects the bot does not decide what others may open.
  if (telegram && !hasPermission(user.role, "integrations:manage")) return apiError("Insufficient permissions", 403);
  if (Object.keys(workspace).length > 0 && !hasPermission(user.role, "workspace:manage")) return apiError("Insufficient permissions", 403);

  // The form never receives the stored token: empty keeps it, null removes it.
  const { botToken: sent, ...flags } = telegram ?? {};
  const botToken = sent === null ? "" : sent?.trim() || undefined;
  const next = await updateSettings({ ...workspace, telegram: { ...flags, ...(botToken === undefined ? {} : { botToken }) } });

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "updated",
    entity: "settings",
    entityId: null,
    summary: sent !== undefined && sent !== "" ? "updated the Telegram alerting credentials" : workspace.sections ? "changed which sections are open" : telegram ? "updated alerting settings" : "updated workspace settings",
  });

  // A new bot starts without its command menu; Telegram being unreachable must not fail the save.
  if (botToken) background("telegram commands", () => setBotCommands(botToken));

  return json({ settings: mask(next) });
});
