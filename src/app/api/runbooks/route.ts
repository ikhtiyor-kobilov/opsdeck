import { eq } from "drizzle-orm";
import { db } from "@/db";
import { runbookRevisions, runbooks } from "@/db/schema";
import { json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { listRunbooks } from "@/lib/queries";
import { slugify } from "@/lib/utils";
import { runbookInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => {
  const params = new URL(request.url).searchParams;
  const data = await listRunbooks({
    q: params.get("q") ?? undefined,
    status: params.get("status") ?? undefined,
    service: params.get("service") ?? undefined,
    tag: params.get("tag") ?? undefined,
  });
  return json({ runbooks: data });
});

async function uniqueSlug(base: string) {
  const root = slugify(base) || "runbook";
  let candidate = root;
  let n = 2;
  while (true) {
    const existing = await db
      .select({ id: runbooks.id })
      .from(runbooks)
      .where(eq(runbooks.slug, candidate))
      .limit(1);
    if (existing.length === 0) return candidate;
    candidate = `${root}-${n++}`.slice(0, 60);
  }
}

export const POST = withWriter(async ({ user, request }) => {
  const input = await readBody(request, runbookInputSchema);
  const slug = await uniqueSlug(input.slug ?? input.title);

  const [created] = await db
    .insert(runbooks)
    .values({
      slug,
      title: input.title,
      summary: input.summary ?? null,
      body: input.body,
      category: input.category,
      tags: input.tags,
      status: input.status,
      serviceId: input.serviceId ?? null,
      authorId: user.id,
      estimatedMinutes: input.estimatedMinutes,
      version: 1,
    })
    .returning();

  await db.insert(runbookRevisions).values({
    runbookId: created.id,
    version: 1,
    title: created.title,
    summary: created.summary,
    body: created.body,
    note: input.revisionNote ?? "Initial draft",
    editorId: user.id,
    editorName: user.name,
  });

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "created",
    entity: "runbook",
    entityId: created.id,
    summary: `created runbook “${created.title}”`,
    meta: { status: created.status },
  });

  return json({ runbook: created }, 201);
});


