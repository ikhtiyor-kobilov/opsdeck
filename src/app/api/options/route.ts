import { json, withAuth } from "@/lib/api";
import { listServiceOptions } from "@/lib/queries";
import { listMemberOptions, listOpenIncidentOptions } from "@/lib/ops/queries";
import { sectionsFor } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Pick lists for the forms that open on top of any page. */
export const GET = withAuth(async ({ user }) => {
  const open = await sectionsFor(user.role);
  const [services, members, incidents] = await Promise.all([open.has("services") ? listServiceOptions() : [], listMemberOptions(), open.has("incidents") ? listOpenIncidentOptions() : []]);
  return json({ services, members, incidents });
});
