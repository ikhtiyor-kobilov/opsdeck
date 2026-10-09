import { json, readBody, withAuth } from "@/lib/api";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "@/lib/notifications";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user }) => {
  const data = await listNotifications(user.id);
  return json(data);
});

export const POST = withAuth(async ({ user, request }) => {
  const input = await readBody(
    request,
    z.object({
      id: z.number().int().positive().optional(),
      all: z.boolean().optional(),
    }),
  );

  if (input.all) {
    await markAllNotificationsRead(user.id);
    return json({ ok: true, marked: "all" });
  }
  if (input.id) {
    await markNotificationRead(user.id, input.id);
    return json({ ok: true, marked: input.id });
  }
  return json({ ok: false, error: "Provide an id or all:true" }, 422);
});
