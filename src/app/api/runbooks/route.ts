import { eq } from "drizzle-orm";
import { db } from "@/db";
import { runbookRevisions, runbooks } from "@/db/schema";
import { apiError, json, readBody, withAuth, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { apiSlice, pageFacts } from "@/lib/paging";
import { listRunbooks } from "@/lib/queries";
import { hasPermission } from "@/lib/rbac";
import { runbookEvent } from "@/lib/runbook-event";
import { slugify } from "@/lib/utils";
import { runbookInputSchema } from "@/lib/validation";
import { dispatchWebhooks } from "@/lib/webhooks";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => {
  const params = new URL(request.url).searchParams;
  const list = await listRunbooks({
    q: params.get("q") ?? undefined,
    status: params.get("status") ?? undefined,
    tag: params.get("tag") ?? undefined,
    track: params.get("track") ?? undefined,
  }, apiSlice(params));
  return json({ runbooks: list.rows, ...pageFacts(list) });
});

async function uniqueSlug(base: string) {
  const root = slugify(base);
  let candidate = root;
  let n = 2;
  while (true) {
    const existing = await db
      .select({ id: runbooks.id })
      .from(runbooks)
      .where(eq(runbooks.slug, candidate))
      .limit(1);
    if (existing.length === 0) return candidate;
    candidate = `${root.slice(0, 55)}-${n++}`;
  }
}

export const POST = withWriter(async ({ user, request }) => {
  const input = await readBody(request, runbookInputSchema);
  if (input.status === "published" && !hasPermission(user.role, "runbook:publish")) {
    return apiError("You can save a draft, but publishing needs the runbook:publish permission", 403);
  }
  const slug = await uniqueSlug(input.slug ?? input.title);

  const [created] = await db
    .insert(runbooks)
    .values({
      slug,
      title: input.title,
      summary: input.summary ?? null,
      body: input.body,
      category: input.category,
      track: input.track ?? null,
      tags: input.tags,
      status: input.status,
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

  if (created.status === "published") dispatchWebhooks("runbook.published", runbookEvent(created));
  return json({ runbook: created }, 201);
});
