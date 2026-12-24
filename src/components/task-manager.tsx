"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { ActionButton, DateTimeInput, ErrorNote, Field, IdSelect, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { MarkdownEditor } from "@/components/markdown-editor";
import { SectionLink } from "@/components/section-link";
import { Time } from "@/components/time";
import { Avatar } from "@/components/ui";
import { api, changedFields } from "@/lib/client";
import { calloutLabels, renderMarkdown } from "@/lib/markdown";
import { TASK_KINDS, TASK_PRIORITIES, TASK_STATUSES } from "@/lib/ops/options";
import type { TaskRow } from "@/lib/ops/queries";
import { cn } from "@/lib/utils";

type Member = { id: number; name: string };
type Options = { services: { id: number; name: string }[] };
type Defaults = { kind?: string; incidentId?: number | null; serviceId?: number | null };

const PRIORITY: Record<string, string> = { p1: "bg-fire/15 text-danger", p2: "bg-alarm/15 text-hot", p3: "bg-surface-2 text-ink", p4: "bg-surface-2 text-muted" };

function TaskForm({ task, defaults, members, readOnly, onDone }: { task: TaskRow | null; defaults?: Defaults; members: Member[]; readOnly?: boolean; onDone: () => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [options, setOptions] = useState<Options | null>(null);
  const [form, setForm] = useState({
    title: task?.title ?? "",
    description: task?.description ?? "",
    kind: task?.kind ?? defaults?.kind ?? "task",
    status: task?.status ?? "todo",
    priority: task?.priority ?? "p3",
    assigneeId: task?.assigneeId ?? null,
    dueAt: task?.dueAt ? new Date(task.dueAt).toISOString() : null,
    serviceId: task?.serviceId ?? defaults?.serviceId ?? null,
    incidentId: task?.incidentId ?? defaults?.incidentId ?? null,
    externalRef: task?.externalRef ?? "",
  });
  const [opened] = useState(form);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const linked = form.serviceId || form.externalRef;
  const loadOptions = async () => {
    if (options) return;
    const result = await api<Options>("/api/options");
    if (result.ok) setOptions(result.data);
  };

  if (readOnly && task) {
    return (
      <div className="space-y-3 p-5 text-[15px]">
        <p className="figure text-[14px] text-muted">{task.ref}</p>
        <p className="font-medium">{task.title}</p>
        {task.description ? <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(task.description, calloutLabels(t)) }} /> : null}
        <p className="text-muted">
          {t(`tk.status.${task.status}`)}, {task.assigneeName ?? t("tk.unassigned")}
        </p>
      </div>
    );
  }

  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={task ? t("common.save") : t("tk.create")}
      onSubmit={() => void run(task ? `/api/tasks/${task.id}` : "/api/tasks", { method: task ? "PATCH" : "POST", body: task ? changedFields(form, opened) : form }, { toast: t(task ? "common.saved" : "tk.created"), then: onDone })}
      extra={
        task ? (
          <ActionButton url={`/api/tasks/${task.id}`} method="DELETE" confirm={t("common.deleteAsk")} then={onDone}>
            {t("common.delete")}
          </ActionButton>
        ) : null
      }
    >
      {task ? (
        <p className="text-[13px] text-muted">
          {task.createdByName}, <Time value={task.createdAt} />
          {task.incidentId ? (
            <>
              {", "}
              <SectionLink href={`/incidents/${task.incidentId}`} className="link">
                {task.incidentRef}
              </SectionLink>
            </>
          ) : null}
        </p>
      ) : null}
      <Field label={t("tk.title")}>
        <input autoFocus={!task} required minLength={3} maxLength={200} className="input text-[15px]" value={form.title} onChange={(event) => set({ title: event.target.value })} />
      </Field>
      <div>
        <p className="label mb-1">{t("common.description")}</p>
        <MarkdownEditor value={form.description} onChange={(description) => set({ description })} label={t("common.description")} minHeight={140} maxLength={10_000} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("common.status")}>
          <select className="input" value={form.status} onChange={(event) => set({ status: event.target.value as TaskRow["status"] })}>
            {TASK_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`tk.status.${value}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("common.priority")}>
          <select className="input" value={form.priority} onChange={(event) => set({ priority: event.target.value })}>
            {TASK_PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {t(`tk.pri.${value}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("tk.assignee")}>
          <IdSelect value={form.assigneeId} onChange={(assigneeId) => set({ assigneeId })} options={members.map((member) => ({ value: member.id, label: member.name }))} empty={t("tk.unassigned")} />
        </Field>
        <Field label={t("common.dueDate")}>
          <DateTimeInput value={form.dueAt} onChange={(dueAt) => set({ dueAt })} />
        </Field>
        <Field label={t("tk.kind")}>
          <select className="input" value={form.kind} onChange={(event) => set({ kind: event.target.value })}>
            {TASK_KINDS.map((value) => (
              <option key={value} value={value}>
                {t(`tk.kind.${value}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <details open={Boolean(linked)} onToggle={() => void loadOptions()} className="border-t border-line pt-3">
        <summary className="label cursor-pointer">{t("tk.links")}</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Field label={t("common.service")}>
            <IdSelect value={form.serviceId} onChange={(serviceId) => set({ serviceId })} options={options?.services.map((s) => ({ value: s.id, label: s.name })) ?? (form.serviceId ? [{ value: form.serviceId, label: task?.serviceName ?? "…" }] : [])} />
          </Field>
          <Field label={t("tk.externalRef")}>
            <input maxLength={120} className="input" placeholder={t("tk.externalRefHint")} value={form.externalRef} onChange={(event) => set({ externalRef: event.target.value })} />
          </Field>
        </div>
      </details>
    </SheetForm>
  );
}

export function NewTask({ members, defaults, label, startOpen = false }: { members: Member[]; defaults?: Defaults; label?: string; startOpen?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(startOpen);
  const close = () => {
    setOpen(false);
    // Reloading the page must not open the form again.
    if (startOpen) window.history.replaceState(null, "", "/tasks");
  };
  return (
    <>
      <button type="button" className={label ? "btn btn-ghost btn-sm" : "btn btn-primary"} onClick={() => setOpen(true)}>
        <Plus size={16} /> {label ?? t("tk.new")}
      </button>
      <Sheet open={open} onClose={close} title={t("tk.new")}>
        <TaskForm task={null} defaults={defaults} members={members} onDone={close} />
      </Sheet>
    </>
  );
}

/** One-line add for lists on other pages, such as the follow-ups of an incident. */
export function TaskComposer({ defaults, members }: { defaults: Defaults; members: Member[] }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState<number | null>(null);
  return (
    <form
      className="space-y-2 border-t border-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run("/api/tasks", { method: "POST", body: { ...defaults, title, assigneeId } }, { toast: t("tk.created"), then: () => setTitle("") });
      }}
    >
      <input required minLength={3} maxLength={200} className="input" placeholder={t("inc.addFollowUp")} aria-label={t("inc.addFollowUp")} value={title} onChange={(event) => setTitle(event.target.value)} />
      <div className="flex gap-2">
        <IdSelect label={t("tk.assignee")} value={assigneeId} onChange={setAssigneeId} options={members.map((member) => ({ value: member.id, label: member.name }))} empty={t("tk.unassigned")} />
        <button type="submit" disabled={pending || title.trim().length < 3} className="btn btn-ghost">
          {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("common.add")}
        </button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}

export function TaskBoard({ tasks, linked, openId, members, canManage }: { tasks: TaskRow[]; linked: TaskRow | null; openId: number | null; members: Member[]; canManage: boolean }) {
  const { t } = useI18n();
  const { run, error } = useAction();
  const [selected, setSelected] = useState<number | null>(openId);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // Where cards were dropped, until the row comes back changed: from then on the server is right.
  const [moved, setMoved] = useState<Record<number, { status: TaskRow["status"]; since: number }>>({});
  const statusOf = (task: TaskRow) => (moved[task.id]?.since === new Date(task.updatedAt).getTime() ? moved[task.id]!.status : task.status);
  const current = tasks.find((task) => task.id === selected) ?? (linked?.id === selected ? linked : null);

  const drop = async (status: TaskRow["status"]) => {
    const task = tasks.find((candidate) => candidate.id === dragging);
    setOver(null);
    setDragging(null);
    if (!task || statusOf(task) === status) return;
    const { id } = task;
    setMoved((map) => ({ ...map, [id]: { status, since: new Date(task.updatedAt).getTime() } }));
    const ok = await run(`/api/tasks/${id}`, { method: "PATCH", body: { status } });
    if (!ok) setMoved(({ [id]: _failed, ...rest }) => rest);
  };

  return (
    <>
      <ErrorNote>{error}</ErrorNote>
      <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
        {TASK_STATUSES.map((status) => {
          const cards = tasks.filter((task) => statusOf(task) === status);
          return (
            <section
              key={status}
              onDragOver={(event) => {
                if (dragging === null) return;
                event.preventDefault();
                setOver(status);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={() => void drop(status)}
              className={cn("rounded-panel border border-line bg-canvas-2/60 p-2", over === status && "border-accent bg-accent/10")}
            >
              <h2 className="flex items-baseline justify-between px-2 pb-2 pt-1 text-[15px]">
                {t(`tk.status.${status}`)} <span className="figure text-[14px] text-muted">{cards.length}</span>
              </h2>
              <ul className="min-h-16 space-y-2">
                {cards.map((task) => {
                  const late = task.status !== "done" && task.dueAt !== null && new Date(task.dueAt).getTime() < new Date().getTime();
                  return (
                    <li key={task.id} draggable={canManage} onDragStart={() => setDragging(task.id)} onDragEnd={() => setDragging(null)} className={cn("panel", dragging === task.id && "opacity-40", canManage && "cursor-grab")}>
                      <button type="button" onClick={() => setSelected(task.id)} className="block w-full px-3 py-2.5 text-left hover:bg-surface-2">
                        <span className="flex items-center gap-2 text-[13px] text-muted">
                          <span className={cn("figure rounded-tag px-1.5 text-[12.5px]", PRIORITY[task.priority])}>{task.priority.toUpperCase()}</span>
                          <span className="figure text-[12.5px]">{task.ref}</span>
                          {task.kind !== "task" ? <span className="truncate">{t(`tk.kind.${task.kind}`)}</span> : null}
                        </span>
                        <span className={cn("mt-1 block text-[14.5px] font-medium leading-snug", task.status === "done" && "text-muted line-through")}>{task.title}</span>
                        <span className="mt-2 flex items-center gap-2 text-[13px] text-muted">
                          {task.assigneeName ? <Avatar name={task.assigneeName} accent={task.assigneeAccent} size={20} /> : null}
                          <span className="min-w-0 flex-1 truncate">{task.assigneeName ?? t("tk.unassigned")}</span>
                          {task.dueAt && task.status !== "done" ? <Time value={task.dueAt} style="relative" className={cn(late && "font-semibold text-danger")} /> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <Sheet
        open={current !== null}
        title={current?.ref ?? ""}
        onClose={() => {
          setSelected(null);
          // Otherwise a reload would open the same task again.
          if (openId) window.history.replaceState(null, "", "/tasks");
        }}
      >
        {current ? <TaskForm key={current.id} task={current} members={members} readOnly={!canManage} onDone={() => setSelected(null)} /> : null}
      </Sheet>
    </>
  );
}
