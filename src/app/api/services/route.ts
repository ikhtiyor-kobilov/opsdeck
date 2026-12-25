import { eq } from "drizzle-orm";
import { db } from "@/db";
import { services } from "@/db/schema";
import { json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { loadCatalogue, setDependencies } from "@/lib/ops/catalogue";
import { slugify } from "@/lib/utils";
import { serviceInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async () => {
  const { services: rows } = await loadCatalogue();
  // `status` stays what a person declared; `health` is what the console has worked out.
  return json({ services: rows.map(({ service, ...rest }) => ({ ...service, ...rest })) });
});

export const POST = withWriter(async ({ user, request }) => {
  const input = await readBody(request, serviceInputSchema);
  const slug = slugify(input.slug ?? input.name);
  const existing = await db.select({ id: services.id }).from(services).where(eq(services.slug, slug)).limit(1);
  if (existing.length) return json({ error: "A service with that slug already exists" }, 409);

  const [created] = await db
    .insert(services)
    .values({
      slug,
      name: input.name,
      description: input.description ?? null,
      tier: input.tier,
      status: input.status,
      ownerTeam: input.ownerTeam ?? null,
      channel: input.channel ?? null,
      repoUrl: input.repoUrl || null,
      dashboardUrl: input.dashboardUrl || null,
      logsUrl: input.logsUrl || null,
      scheduleId: input.scheduleId ?? null,
    })
    .returning();
  if (input.dependsOn?.length) await setDependencies(created.id, input.dependsOn);

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "registered",
    entity: "service",
    entityId: created.id,
    summary: `registered service ${created.name} (${created.tier})`,
  });

  return json({ service: created }, 201);
});
