import { json, readBody, withPermission } from "@/lib/api";
import { acknowledgeAlert, resolveAlerts } from "@/lib/ops/alert-state";
import { alertBulkSchema } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

export const POST = withPermission("alert:manage", async ({ user, request }) => {
  const { action, ids } = await readBody(request, alertBulkSchema);
  if (action === "resolve") return json({ changed: (await resolveAlerts(ids, user)).length });
  let changed = 0;
  for (const id of ids) if (await acknowledgeAlert(id, user)) changed += 1;
  return json({ changed });
});
