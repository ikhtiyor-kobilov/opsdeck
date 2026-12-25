import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { ContentTable } from "@/components/content-table";
import { FilterBar } from "@/components/filter-bar";
import { Pager } from "@/components/pager";
import { SectionIcon } from "@/components/section-icon";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { CONTENT_KINDS, HAND_OVER, listContent, type ContentKind } from "@/lib/content-admin";
import { getI18n } from "@/lib/i18n";
import { listMemberOptions } from "@/lib/ops/queries";
import { pageOf } from "@/lib/paging";
import { canWrite } from "@/lib/rbac";
import { sectionsFor } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("adm.tab.content") };
}

/** Where a new record of each kind is made. */
const CREATE: Record<ContentKind, string> = { tasks: "/tasks", notes: "/notes", documents: "/documents/new", sheets: "/sheets", files: "/files", runbooks: "/runbooks/new", reminders: "/reminders" };

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string; page?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireUser()]);
  if (!canWrite(user, "workspace:manage")) redirect("/admin");
  const kind = CONTENT_KINDS.find((value) => value === params.kind) ?? CONTENT_KINDS[0];
  const page = pageOf(params.page);
  const movable = (HAND_OVER as readonly string[]).includes(kind);
  const [list, open, members] = await Promise.all([listContent(kind, user.id, params.q, { page }), sectionsFor(user.role), movable ? listMemberOptions() : null]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("adm.tab.content")}
        description={t("adm.content.description")}
        actions={
          open.has(kind) ? (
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
        {list.rows.length === 0 ? (
          <EmptyState title={t(params.q ? "common.noResults" : "adm.empty")} description={t(params.q ? "common.noResultsHint" : "adm.emptyHint")} />
        ) : (
          <ContentTable key={kind} kind={kind} rows={list.rows} linked={open.has(kind)} members={members?.map(({ id, name }) => ({ id, name })) ?? null} />
        )}
      </Panel>
      <Pager path="/admin/content" params={{ ...params, kind }} list={list} t={t} />
    </div>
  );
}
