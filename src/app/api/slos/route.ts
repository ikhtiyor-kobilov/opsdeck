import { db } from "@/db";
import { slos } from "@/db/schema";
import { json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { sloSchema } from "@/lib/ops/platform-validation";
import { backfill, listSlos } from "@/lib/ops/slos";

export const dynamic = "force-dynamic";

export const GET = withAuth(async () => json({ slos: await listSlos() }));

export const POST = withPermission("monitor:manage", async ({ user, request }) => {
  const input = await readBody(request, sloSchema);
  const [slo] = await db.insert(slos).values(input).returning();
  await backfill(slo!);
  await audit(user, "created", "slo", slo!.id, `created SLO “${slo!.name}” (${slo!.target}%)`);
  return json({ slo }, 201);
});
