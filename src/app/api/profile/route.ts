import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { editOf, json, readBody, withAuth } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { isLocale } from "@/lib/dictionaries";
import { LOCALE_COOKIE } from "@/lib/i18n";
import { preferencesSchema } from "@/lib/preferences";
import { isValidTimeZone } from "@/lib/time";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const PATCH = withAuth(async ({ user, request }) => {
  const input = await readBody(
    request,
    z.object({
      name: z.string().min(2).max(80).optional(),
      team: z.string().max(80).nullable().optional(),
      timezone: z.string().refine(isValidTimeZone, "Unknown time zone").optional(),
      accent: z.enum(["cyan", "violet", "emerald", "amber", "rose"]).optional(),
      locale: z.enum(["uz", "en", "ru"]).optional(),
      telegramEnabled: z.boolean().optional(),
      preferences: editOf(preferencesSchema).optional(),
    }),
  );

  const [updated] = await db
    .update(users)
    .set({
      name: input.name ?? user.name,
      team: input.team === undefined ? user.team : input.team,
      timezone: input.timezone ?? user.timezone,
      accent: input.accent ?? user.accent,
      locale: input.locale ?? user.locale,
      telegramEnabled: input.telegramEnabled ?? undefined,
      preferences: input.preferences ? { ...user.preferences, ...input.preferences } : undefined,
    })
    .where(eq(users.id, user.id))
    .returning({
      id: users.id,
      name: users.name,
      team: users.team,
      timezone: users.timezone,
      accent: users.accent,
      locale: users.locale,
      telegramChatId: users.telegramChatId,
      preferences: users.preferences,
    });

  if (input.locale && isLocale(input.locale)) {
    const jar = await cookies();
    jar.set(LOCALE_COOKIE, input.locale, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }

  if (input.name && input.name !== user.name) {
    await logActivity({
      actorId: user.id,
      actorName: updated.name,
      verb: "updated",
      entity: "user",
      entityId: user.id,
      summary: "updated their profile",
    });
  }

  return json({ profile: updated });
});
