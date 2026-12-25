import { eq } from "drizzle-orm";
import { db } from "@/db";
import { assets } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { assetSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

const patchSchema = editOf(assetSchema);

export const PATCH = withPermission("asset:write", async ({ user, request, params }) => {
  const [asset] = await db.update(assets).set({ ...(await readBody(request, patchSchema)), updatedAt: new Date() }).where(eq(assets.id, idParam(params))).returning();
  if (!asset) return apiError("Asset not found", 404);
  await audit(user, "updated", "asset", asset.id, `updated ${asset.name} in the inventory`);
  return json({ asset });
});

export const DELETE = withPermission("content:delete", async ({ user, params }) => {
  const id = idParam(params);
  const [gone] = await db.delete(assets).where(eq(assets.id, id)).returning({ name: assets.name });
  if (!gone) return apiError("Asset not found", 404);
  await audit(user, "deleted", "asset", id, `removed ${gone.name} from the inventory`);
  return json({ ok: true });
});
