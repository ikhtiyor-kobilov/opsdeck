import { eq } from "drizzle-orm";
import { db } from "@/db";
import { backupJobs } from "@/db/schema";
import { apiError, idParam, json, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { newBackupToken } from "@/lib/ops/backups";

export const dynamic = "force-dynamic";

/** A new token. The old one stops working at once. */
export const POST = withPermission("backup:manage", async ({ user, params }) => {
  const { token, hash } = newBackupToken();
  const [job] = await db.update(backupJobs).set({ tokenHash: hash }).where(eq(backupJobs.id, idParam(params))).returning({ id: backupJobs.id, name: backupJobs.name });
  if (!job) return apiError("Backup job not found", 404);
  await audit(user, "updated", "backup", job.id, `issued a new token for backup job “${job.name}”`);
  return json({ token });
});
