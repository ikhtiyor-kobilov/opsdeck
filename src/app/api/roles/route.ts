import { json, readBody, withPermission } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { translate } from "@/lib/dictionaries";
import {
  PERMISSION_CATALOGUE,
  ROLE_KEYS,
  getMatrix,
  grantPermission,
} from "@/lib/rbac";
import { z } from "zod";

export const dynamic = "force-dynamic";

export const GET = withPermission("team:manage", async () => {
  const matrix = await getMatrix();
  return json({
    roles: ROLE_KEYS.map((key) => ({
      key,
      label: translate("en", `role.${key}`),
      description: null,
      permissions: PERMISSION_CATALOGUE.map((permission) => ({
        key: permission.key,
        category: permission.category,
        granted: matrix.get(key)?.has(permission.key) ?? false,
      })),
    })),
    permissions: PERMISSION_CATALOGUE,
  });
});

export const PATCH = withPermission("rbac:manage", async ({ user, request }) => {
  const input = await readBody(
    request,
    z.object({
      roleKey: z.enum(ROLE_KEYS),
      permissionKey: z.string().min(3).max(60),
      granted: z.boolean(),
    }),
  );

  if (!PERMISSION_CATALOGUE.some((p) => p.key === input.permissionKey)) {
    return json({ error: "Unknown permission" }, 422);
  }
  if (input.roleKey === "admin" && !input.granted) {
    return json({ error: "Admin role must keep every permission" }, 422);
  }

  await grantPermission(input.roleKey, input.permissionKey, input.granted);

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "updated",
    entity: "rbac",
    entityId: null,
    summary: `${input.granted ? "granted" : "revoked"} ${input.permissionKey} for ${input.roleKey}`,
  });

  return json({ ok: true });
});
