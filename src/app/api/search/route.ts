import { withAuth } from "@/lib/api";
import { globalSearch } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const results = await globalSearch(q);
  return Response.json(results);
});
