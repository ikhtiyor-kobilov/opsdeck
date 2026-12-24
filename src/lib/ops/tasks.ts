import { and, eq, isNotNull, isNull, lt, ne } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/db";
import { tasks, users, type Task } from "@/db/schema";
import { audit } from "@/lib/audit";
import { background } from "@/lib/background";
import { baseUrl } from "@/lib/base-url";
import { notifyUsers } from "@/lib/notifications";
import { nextRef } from "@/lib/ops/refs";
import type { taskSchema } from "@/lib/ops/validation";
import { getSettings } from "@/lib/settings";
import { sayIn, sendTelegramMessage, taskMessage, wantsTelegram } from "@/lib/telegram";

/** What the console, the API and the bot do with tasks in common. */

type Actor = { id: number; name: string };

export async function createTask(actor: Actor, input: z.output<typeof taskSchema>): Promise<Task> {
  const task = await db.transaction(async (tx) => {
    const { id, ref } = await nextRef(tx, "tasks", "TSK");
    const [row] = await tx
      .insert(tasks)
      .values({ ...input, id, ref, createdById: actor.id, createdByName: actor.name, completedAt: input.status === "done" ? new Date() : null })
      .returning();
    return row!;
  });
  await audit(actor, "created", "task", task.id, `created ${task.ref}: ${task.title}`);
  await tellAssignee(task, actor.id);
  return task;
}

/** Marks a task done. Null when there is no such task or it is done already. */
export async function finishTask(id: number, actor: Actor): Promise<Task | null> {
  const now = new Date();
  const [task] = await db
    .update(tasks)
    .set({ status: "done", completedAt: now, updatedAt: now })
    .where(and(eq(tasks.id, id), ne(tasks.status, "done")))
    .returning();
  if (task) await audit(actor, "completed", "task", id, `moved task ${task.ref} to done`);
  return task ?? null;
}

type Reason = "n.taskAssigned" | "n.taskOverdue";

/** In the console, and on the phone with a button that closes the task. */
async function tell(task: Task, reason: Reason) {
  if (!task.assigneeId) return;
  await notifyUsers([task.assigneeId], (t) => ({ kind: "mention", title: t(reason, { ref: task.ref }), body: task.title, href: `/tasks?open=${task.id}`, icon: "task" }));
  const { telegram } = await getSettings();
  if (!telegram.botToken || !telegram.alertOnTasks) return;
  const [person] = await db.select().from(users).where(and(eq(users.id, task.assigneeId), eq(users.active, true)));
  if (!person || !(await wantsTelegram(person, "tasks"))) return;
  const say = sayIn(person.locale);
  await sendTelegramMessage(person.telegramChatId!, taskMessage(say, { headline: say(reason, { ref: task.ref }), title: task.title, dueAt: task.dueAt, timeZone: person.timezone, url: `${baseUrl()}/tasks?open=${task.id}` }), {
    buttons: [{ text: say("tg.markDone"), data: `done:${task.id}` }],
  });
}

/** Nobody has to be told about a task they gave to themselves. */
export async function tellAssignee(task: Task, actorId: number) {
  if (!task.assigneeId || task.assigneeId === actorId || task.status === "done") return;
  // Telegram being slow must not hold up whoever is saving the task.
  background("task assigned", () => tell(task, "n.taskAssigned"));
}

/** Once per deadline. The update is the claim, so two sweeps at a time never tell twice. */
export async function sweepOverdueTasks() {
  const now = new Date();
  const late = await db
    .update(tasks)
    .set({ dueNotifiedAt: now })
    .where(and(ne(tasks.status, "done"), lt(tasks.dueAt, now), isNotNull(tasks.assigneeId), isNull(tasks.dueNotifiedAt)))
    .returning();
  for (const task of late) await tell(task, "n.taskOverdue");
  return late.length;
}
