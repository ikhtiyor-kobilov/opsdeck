import { db } from "@/db";
import { sheets } from "@/db/schema";
import { json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { listSheets } from "@/lib/knowledge/queries";
import { sheetSchema } from "@/lib/knowledge/validation";
import { apiSlice, pageFacts } from "@/lib/paging";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ user, request }) => {
  const params = new URL(request.url).searchParams;
  const list = await listSheets(user.id, { q: params.get("q") ?? undefined }, apiSlice(params));
  return json({ sheets: list.rows, ...pageFacts(list) });
});

/** Rows are added separately, so an import of thousands of them is sent in parts. */
export const POST = withPermission("sheet:write", async ({ user, request }) => {
  const input = await readBody(request, sheetSchema);
  const [sheet] = await db.insert(sheets).values({ ...input, ownerId: user.id, ownerName: user.name }).returning();
  if (sheet!.visibility === "team") await audit(user, "created", "sheet", sheet!.id, `created table “${sheet!.title}”`);
  return json({ sheet }, 201);
});
