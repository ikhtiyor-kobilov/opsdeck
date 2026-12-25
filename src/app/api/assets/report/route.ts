import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { assets } from "@/db/schema";
import { json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { assetSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

// What a machine knows about itself. Owner, status and notes stay with people.
const reportSchema = assetSchema.pick({ name: true, addresses: true, os: true, cpuCores: true, memoryMb: true, diskGb: true, patchedAt: true, pendingUpdates: true, rebootRequired: true }).extend({
  kind: assetSchema.shape.kind.unwrap().optional(),
  environment: assetSchema.shape.environment.unwrap().optional(),
});

/** Sent by a daily script or Ansible. The first report adds the machine, later ones refresh it. */
export const POST = withPermission("asset:write", async ({ user, request }) => {
  const facts = await readBody(request, reportSchema);
  const known = Object.fromEntries(Object.entries(facts).filter(([key, value]) => value !== undefined && key !== "name" && (key !== "addresses" || facts.addresses.length > 0)));
  const refresh = async () => (await db.update(assets).set({ ...known, reportedAt: new Date(), updatedAt: new Date() }).where(eq(sql`lower(${assets.name})`, facts.name.toLowerCase())).returning({ id: assets.id, name: assets.name }))[0];
  let row = await refresh();
  let isNew = false;
  if (!row) {
    [row] = await db.insert(assets).values({ ...facts, reportedAt: new Date() }).onConflictDoNothing().returning({ id: assets.id, name: assets.name });
    isNew = Boolean(row);
    // Two first reports at the same moment: the one that lost refreshes what the other has written.
    row ??= await refresh();
  }
  // A line a day from every machine would bury the audit trail, so only the first one is written.
  if (isNew) await audit(user, "created", "asset", row!.id, `added ${row!.name} to the inventory`);
  return json({ id: row!.id, created: isNew }, isNew ? 201 : 200);
});
