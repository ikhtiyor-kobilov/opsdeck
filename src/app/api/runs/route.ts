import { eq } from "drizzle-orm";
import { db } from "@/db";
import { runbooks, runs } from "@/db/schema";
import { apiError, json, readBody, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { parseRunSteps } from "@/lib/markdown";
import { runSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const POST = withWriter(async ({ user, request }) => {
  const input = await readBody(request, runSchema);
  const rows = await db.select().from(runbooks).where(eq(runbooks.id, input.runbookId)).limit(1);
  const runbook = rows[0];
  if (!runbook) return apiError("Runbook not found", 404);

  const steps = parseRunSteps(runbook.body);
  if (steps.length === 0) {
    return apiError(
      "This runbook has no executable checklist. Add `- [ ] step` items to its body.",
      422,
    );
  }

  const [created] = await db
    .insert(runs)
    .values({
      runbookId: runbook.id,
      incidentId: input.incidentId ?? null,
      startedById: user.id,
      startedByName: user.name,
      status: "running",
      steps,
    })
    .returning();

  await logActivity({
    actorId: user.id,
    actorName: user.name,
    verb: "ran",
    entity: "runbook",
    entityId: runbook.id,
    summary: `started executing “${runbook.title}”`,
    meta: { runId: created.id, steps: steps.length },
  });

  return json({ run: created }, 201);
}, "runbook:run");
