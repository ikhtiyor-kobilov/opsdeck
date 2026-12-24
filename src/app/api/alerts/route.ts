import { json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { fingerprintOf } from "@/lib/ops/alert-payloads";
import { announceNewAlerts, raiseAlert } from "@/lib/ops/alerts";
import { listAlerts } from "@/lib/ops/queries";
import { alertCreateSchema } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => {
  const params = new URL(request.url).searchParams;
  return json({ alerts: await listAlerts({ state: params.get("state") ?? undefined, severity: params.get("severity") ?? undefined, q: params.get("q") ?? undefined }) });
});

/** Raised by hand: somebody noticed what monitoring does not report. */
export const POST = withPermission("alert:manage", async ({ user, request }) => {
  const input = await readBody(request, alertCreateSchema);
  const { alert, isNew } = await raiseAlert({
    source: "manual",
    fingerprint: `manual:${fingerprintOf({ title: input.title.toLowerCase(), service: String(input.serviceId ?? "") })}`,
    title: input.title,
    description: input.description ?? null,
    severity: input.severity,
    serviceId: input.serviceId ?? null,
    labels: { raised_by: user.name },
  });
  if (isNew) {
    await audit(user, "raised", "alert", alert.id, `raised alert “${alert.title}”`);
    await announceNewAlerts([alert]);
  }
  return json({ alert }, isNew ? 201 : 200);
});
