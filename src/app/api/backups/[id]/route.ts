import { eq } from "drizzle-orm";
import { db } from "@/db";
import { backupJobs } from "@/db/schema";
import { apiError, editOf, idParam, json, readBody, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { syncAlert } from "@/lib/ops/alerts";
import { backupSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

const patchSchema = editOf(backupSchema);

export const PATCH = withPermission("backup:manage", async ({ user, request, params }) => {
  const [job] = await db.update(backupJobs).set({ ...(await readBody(request, patchSchema)), updatedAt: new Date() }).where(eq(backupJobs.id, idParam(params))).returning({ id: backupJobs.id, name: backupJobs.name, active: backupJobs.active });
  if (!job) return apiError("Backup job not found", 404);
  if (!job.active) await syncAlert("backup", job.id, null);
  await audit(user, "updated", "backup", job.id, `updated backup job “${job.name}”`);
  return json({ backup: job });
});

export const DELETE = withPermission("backup:manage", async ({ user, params }) => {
  const id = idParam(params);
  const [gone] = await db.delete(backupJobs).where(eq(backupJobs.id, id)).returning({ name: backupJobs.name });
  if (!gone) return apiError("Backup job not found", 404);
  await syncAlert("backup", id, null);
  await audit(user, "deleted", "backup", id, `removed backup job “${gone.name}”`);
  return json({ ok: true });
});
