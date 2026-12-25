import type { Metadata } from "next";
import { Download } from "lucide-react";
import { FilterBar } from "@/components/filter-bar";
import { NewTask, TaskBoard } from "@/components/task-manager";
import { SectionTabs } from "@/components/section-tabs";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { TASK_KINDS, TASK_STATUSES } from "@/lib/ops/options";
import { listBoard, listMemberOptions, listTasks } from "@/lib/ops/queries";
import { pageOf } from "@/lib/paging";
import { canWrite } from "@/lib/rbac";
import { isId } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.tasks") };
}

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; assignee?: string; open?: string; new?: string } & Partial<Record<(typeof TASK_STATUSES)[number], string>>> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("tasks")]);
  const { open, q, kind, assignee } = params;
  const filter = { q, kind, assignee };
  const openId = isId(Number(open)) ? Number(open) : null;
  const steps = Object.fromEntries(TASK_STATUSES.map((status) => [status, pageOf(params[status])]));
  const [board, members] = await Promise.all([listBoard(filter, steps), listMemberOptions()]);
  // A linked task opens even if the filters or a long column keep it off the board.
  const linked = openId && !board.tasks.some((task) => task.id === openId) ? (await listTasks({ id: openId })).rows : [];
  const canManage = canWrite(user, "task:manage");
  const query = new URLSearchParams(Object.entries(filter).filter(([, value]) => value) as [string, string][]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.tasks")}
        actions={
          <>
            <a href={`/api/export/tasks?${query}`} className="btn btn-ghost" download>
              <Download size={16} /> CSV
            </a>
            {canManage ? <NewTask members={members} /> : null}
          </>
        }
      />
      <SectionTabs section="tasks" />
      <FilterBar
        placeholder={t("tk.search")}
        ignore={["open", "new", ...TASK_STATUSES]}
        filters={[
          { key: "kind", label: t("tk.kind"), options: [{ value: "all", label: t("tk.allKinds") }, ...TASK_KINDS.map((value) => ({ value, label: t(`tk.kind.${value}`) }))] },
          {
            key: "assignee",
            label: t("tk.assignee"),
            options: [{ value: "all", label: t("tk.everyone") }, { value: String(user.id), label: t("tk.mine") }, { value: "none", label: t("tk.unassigned") }, ...members.filter((member) => member.id !== user.id).map((member) => ({ value: String(member.id), label: member.name }))],
          },
        ]}
      />
      <TaskBoard key={openId ?? 0} tasks={board.tasks} totals={board.totals} linked={linked[0] ?? null} openId={openId} members={members} canManage={canManage} />
    </div>
  );
}
