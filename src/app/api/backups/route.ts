import { db } from "@/db";
import { backupJobs } from "@/db/schema";
import { json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { listBackupJobs, newBackupToken } from "@/lib/ops/backups";
import { backupSchema } from "@/lib/ops/platform-validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async () => json({ backups: await listBackupJobs() }));

export const POST = withPermission("backup:manage", async ({ user, request }) => {
  const input = await readBody(request, backupSchema);
  const { token, hash } = newBackupToken();
  const [job] = await db.insert(backupJobs).values({ ...input, tokenHash: hash }).returning({ id: backupJobs.id, name: backupJobs.name });
  await audit(user, "created", "backup", job!.id, `created backup job “${job!.name}”`);
  return json({ backup: job, token }, 201);
});
