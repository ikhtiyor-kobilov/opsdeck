import { asc } from "drizzle-orm";
import { db } from "@/db";
import { escalationPolicies } from "@/db/schema";
import { json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { policySchema } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

export const GET = withPermission("alert:configure", async () =>
  json({ policies: await db.select().from(escalationPolicies).orderBy(asc(escalationPolicies.id)) }),
);

export const POST = withPermission("alert:configure", async ({ user, request }) => {
  const input = await readBody(request, policySchema);
  const [created] = await db.insert(escalationPolicies).values(input).returning();
  await audit(user, "created", "escalation", created!.id, `created escalation policy “${created!.name}”`);
  return json({ policy: created }, 201);
});
