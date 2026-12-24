import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { ContentTable } from "@/components/content-table";
import { FilterBar } from "@/components/filter-bar";
import { SectionIcon } from "@/components/section-icon";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { CONTENT_KINDS, HAND_OVER, listContent, PAGE_SIZE, type ContentKind } from "@/lib/content-admin";
import { getI18n } from "@/lib/i18n";
import { listMemberOptions } from "@/lib/ops/queries";
import { canWrite } from "@/lib/rbac";
import { sectionsFor } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("adm.tab.content") };
}

/** Where a new record of each kind is made. Alerts come from monitoring, not from people. */
const CREATE: Partial<Record<ContentKind, string>> = { tasks: "/tasks", notes: "/notes", documents: "/documents/new", sheets: "/sheets", files: "/files", runbooks: "/runbooks/new", services: "/services", incidents: "/incidents/new", changes: "/changes", reminders: "/reminders" };

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string; page?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireUser()]);
  if (!canWrite(user, "workspace:manage")) redirect("/admin");
  const kind = CONTENT_KINDS.find((value) => value === params.kind) ?? CONTENT_KINDS[0];
  const page = Math.max(1, Math.trunc(Number(params.page)) || 1);
  const movable = (HAND_OVER as readonly string[]).includes(kind);
  const [{ rows, total }, open, members] = await Promise.all([listContent(kind, user.id, { q: params.q, page }), sectionsFor(user.role), movable ? listMemberOptions() : null]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (to: number) => `/admin/content?${new URLSearchParams({ kind, ...(params.q ? { q: params.q } : {}), page: String(to) })}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("adm.tab.content")}
        description={t("adm.content.description")}
        actions={
          CREATE[kind] && open.has(kind) ? (
            <Link href={CREATE[kind]} className="btn btn-primary">
              <Plus size={16} /> {t("common.add")}
            </Link>
          ) : null
        }
      />
      <nav aria-label={t("adm.records")} className="flex flex-wrap gap-1.5">
        {CONTENT_KINDS.map((value) => (
          <Link key={value} href={`/admin/content?kind=${value}`} aria-current={value === kind ? "page" : undefined} className="tab border border-line">
            <SectionIcon section={value} size={16} /> {t(`nav.${value}`)}
          </Link>
        ))}
      </nav>
      <FilterBar key={kind} placeholder={t("common.search")} ignore={["page"]} keep="kind" />
      <Panel className="overflow-x-auto">
        {rows.length === 0 ? (
          <EmptyState title={t(params.q ? "common.noResults" : "adm.empty")} description={t(params.q ? "common.noResultsHint" : "adm.emptyHint")} />
        ) : (
          <ContentTable key={kind} kind={kind} rows={rows} linked={open.has(kind)} members={members?.map(({ id, name }) => ({ id, name })) ?? null} />
        )}
      </Panel>
      {pages > 1 ? (
        <div className="flex items-center gap-3 text-[14px] text-muted">
          {page > 1 ? (
            <Link href={link(page - 1)} className="btn btn-ghost btn-sm">
              {t("adm.newer")}
            </Link>
          ) : null}
          <span className="figure">
            {page}/{pages}
          </span>
          {page < pages ? (
            <Link href={link(page + 1)} className="btn btn-ghost btn-sm">
              {t("common.older")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
