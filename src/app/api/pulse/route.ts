import { json, withAuth } from "@/lib/api";
import { getPulse } from "@/lib/ops/queries";
import { sectionsFor } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user }) => json(await getPulse(user.id, await sectionsFor(user.role))));
