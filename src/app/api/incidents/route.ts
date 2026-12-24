import { json, readBody, withAuth, withPermission } from "@/lib/api";
import { declareIncident } from "@/lib/incidents";
import { listIncidents } from "@/lib/queries";
import { incidentInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => {
  const params = new URL(request.url).searchParams;
  const data = await listIncidents({
    status: params.get("status") ?? undefined,
    severity: params.get("severity") ?? undefined,
    q: params.get("q") ?? undefined,
  });
  return json({ incidents: data });
});

export const POST = withPermission("incident:command", async ({ user, request }) => {
  const input = await readBody(request, incidentInputSchema);
  const incident = await declareIncident(
    { ...input, severity: input.severity, detectedAt: input.detectedAt ? new Date(input.detectedAt) : null },
    user,
  );
  return json({ incident }, 201);
});
