import { db } from "@/db";
import { assets } from "@/db/schema";
import { json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { listAssets } from "@/lib/ops/assets";
import { assetSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => json({ assets: await listAssets(Object.fromEntries(new URL(request.url).searchParams)) }));

export const POST = withPermission("asset:write", async ({ user, request }) => {
  const [asset] = await db.insert(assets).values(await readBody(request, assetSchema)).returning();
  await audit(user, "created", "asset", asset!.id, `added ${asset!.name} to the inventory`);
  return json({ asset }, 201);
});
