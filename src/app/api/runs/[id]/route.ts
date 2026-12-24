import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { runbooks, runs } from "@/db/schema";
import { apiError, HttpError, json, readBody, withWriter } from "@/lib/api";
import { logActivity } from "@/lib/auth";
import { runPatchSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const PATCH = withWriter(async ({ user, request, params }) => {
  const { id } = await params;
  const runId = Number(id);
  if (!Number.isInteger(runId)) return apiError("Invalid run id", 400);

  const input = await readBody(request, runPatchSchema);

  // Row-locked read-modify-write: two responders toggling different steps at
  // once must not clobber each other's change, so the run row is locked for
  // the duration of the transaction instead of a bare read + later write.
  const result = await db.transaction(async (tx) => {
    const rows = await tx.select().from(runs).where(eq(runs.id, runId)).for("update").limit(1);
    const run = rows[0];
    if (!run) return null;

    // A finished run is a record of what was done, nobody edits it afterwards.
    if (run.status !== "running") {
      if (input.stepIndex !== undefined || input.status !== run.status) throw new HttpError("This run is already finished", 409);
      return { updated: run, previousStatus: run.status, status: run.status, steps: run.steps };
    }

    let steps = run.steps;
    if (input.stepIndex !== undefined && input.done !== undefined) {
      if (input.stepIndex >= run.steps.length) throw new HttpError("Step out of range", 400);
      steps = run.steps.map((step, index) =>
        index === input.stepIndex
          ? { ...step, done: Boolean(input.done), doneAt: input.done ? new Date().toISOString() : null, doneBy: input.done ? user.name : null }
          : step,
      );
    }

    const allDone = steps.length > 0 && steps.every((s) => s.done);
    const status = input.status ?? (allDone ? "completed" : run.status);

    const [updated] = await tx
      .update(runs)
      .set({
        steps,
        status,
        completedAt: status === "running" ? null : new Date(),
      })
      .where(eq(runs.id, runId))
      .returning();

    if (status !== "running" && run.status === "running") {
      await tx
        .update(runbooks)
        .set({
          runCount: sql`${runbooks.runCount} + 1`,
          lastRunAt: new Date(),
        })
        .where(eq(runbooks.id, run.runbookId));
    }

    return { updated, previousStatus: run.status, status, steps };
  });

  if (!result) return apiError("Run not found", 404);
  const { updated, previousStatus, status, steps } = result;

  if (status !== "running" && previousStatus === "running") {
    await logActivity({
      actorId: user.id,
      actorName: user.name,
      verb: status === "completed" ? "completed" : "aborted",
      entity: "run",
      entityId: runId,
      summary: `${status} a runbook execution (${steps.filter((s) => s.done).length}/${steps.length} steps done)`,
    });
  }

  return json({ run: updated });
}, "runbook:run");
