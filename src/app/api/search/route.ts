import { json, withAuth } from "@/lib/api";
import { searchEverything } from "@/lib/ops/search";
import { sectionsFor } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user, request }) =>
  json({ results: await searchEverything(new URL(request.url).searchParams.get("q") ?? "", { userId: user.id, open: await sectionsFor(user.role) }) }),
);
