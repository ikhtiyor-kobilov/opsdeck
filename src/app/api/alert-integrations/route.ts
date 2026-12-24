import { createHash, randomBytes } from "node:crypto";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { alertIntegrations } from "@/db/schema";
import { json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { integrationSchema } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

export const GET = withPermission("alert:configure", async () => {
  const rows = await db.select().from(alertIntegrations).orderBy(desc(alertIntegrations.createdAt));
  return json({ integrations: rows.map(({ tokenHash: _hash, ...row }) => row) });
});

export const POST = withPermission("alert:configure", async ({ user, request }) => {
  const input = await readBody(request, integrationSchema);
  const token = `oda_${randomBytes(24).toString("base64url")}`;
  const [created] = await db
    .insert(alertIntegrations)
    .values({
      ...input,
      tokenPrefix: token.slice(0, 10),
      tokenHash: createHash("sha256").update(token).digest("hex"),
      createdById: user.id,
    })
    .returning();
  await audit(user, "created", "integration", created!.id, `added alert source “${created!.name}”`);
  // Only the hash is stored; this response is the one chance to copy the token.
  return json({ integration: { id: created!.id, name: created!.name, kind: created!.kind }, token }, 201);
});
