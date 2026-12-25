import { eq } from "drizzle-orm";
import { db } from "@/db";
import { backupJobs } from "@/db/schema";
import { apiError, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { restoreTestSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

/** A copy counts only once somebody has restored it. */
export const POST = withPermission("backup:manage", async ({ user, request, params }) => {
  const { minutes, at = new Date() } = await readBody(request, restoreTestSchema);
  if (at.getTime() > Date.now() + 60_000) return apiError("A restore test cannot be in the future", 422);
  const [job] = await db.update(backupJobs).set({ restoreTestedAt: at, restoreMinutes: minutes, restoreTestedByName: user.name, updatedAt: new Date() }).where(eq(backupJobs.id, idParam(params))).returning({ id: backupJobs.id, name: backupJobs.name });
  if (!job) return apiError("Backup job not found", 404);
  await audit(user, "updated", "backup", job.id, `restored backup “${job.name}” in ${minutes} minutes`);
  return json({ ok: true });
});
