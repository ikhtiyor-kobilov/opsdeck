import { json, readBody, withAuth, withPermission } from "@/lib/api";
import { listTasks } from "@/lib/ops/queries";
import { createTask } from "@/lib/ops/tasks";
import { apiSlice, pageFacts } from "@/lib/paging";
import { taskSchema } from "@/lib/ops/validation";

export const dynamic = "force-dynamic";

export const GET = withAuth(async ({ request }) => {
  const params = new URL(request.url).searchParams;
  const list = await listTasks({ q: params.get("q") ?? undefined, kind: params.get("kind") ?? undefined, assignee: params.get("assignee") ?? undefined }, apiSlice(params));
  return json({ tasks: list.rows, ...pageFacts(list) });
});

export const POST = withPermission("task:manage", async ({ user, request }) => json({ task: await createTask(user, await readBody(request, taskSchema)) }, 201));
