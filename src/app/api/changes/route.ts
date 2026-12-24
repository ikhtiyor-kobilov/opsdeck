import { db } from "@/db";
import { changes } from "@/db/schema";
import { apiError, json, readBody, withAuth, withPermission } from "@/lib/api";
import { audit } from "@/lib/audit";
import { listChanges } from "@/lib/ops/queries";
import { nextRef } from "@/lib/ops/refs";
import { changeSchema } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => {
  const params = new URL(request.url).searchParams;
  return json({ changes: await listChanges({ view: params.get("view") ?? undefined, q: params.get("q") ?? undefined }) });
});

export const POST = withPermission("change:request", async ({ user, request }) => {
  const input = await readBody(request, changeSchema);
  if (input.plannedEnd <= input.plannedStart) return apiError("The window has to end after it starts", 422);
  const change = await db.transaction(async (tx) => {
    const { id, ref } = await nextRef(tx, "changes", "CHG");
    const [row] = await tx
      .insert(changes)
      .values({ ...input, id, ref, requesterId: user.id, requesterName: user.name, implementerId: input.implementerId ?? user.id })
      .returning();
    return row!;
  });
  await audit(user, "created", "change", change.id, `drafted ${change.ref}: ${change.title}`);
  return json({ change }, 201);
});
