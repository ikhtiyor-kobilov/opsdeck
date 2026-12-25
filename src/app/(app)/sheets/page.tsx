import type { Metadata } from "next";
import Link from "next/link";
import { Lock, Table2 } from "lucide-react";
import { FilterBar } from "@/components/filter-bar";
import { Pager } from "@/components/pager";
import { ImportSheet, NewSheet } from "@/components/sheet-list";
import { Time } from "@/components/time";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listSheets } from "@/lib/knowledge/queries";
import { pageOf } from "@/lib/paging";
import { hasPermission } from "@/lib/rbac";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.sheets") };
}

export default async function SheetsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("sheets")]);
  const list = await listSheets(user.id, params, { page: pageOf(params.page) });
  const sheets = list.rows;
  const canCreate = hasPermission(user.role, "sheet:write");
  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.sheets")} description={t("sh.description")} actions={canCreate ? <NewSheet /> : null} />
      {canCreate ? <ImportSheet /> : null}
      <FilterBar placeholder={t("sh.searchTables")} />
      {sheets.length === 0 ? (
        <Panel>
          <EmptyState title={t(params.q ? "common.noResults" : "sh.none")} description={t(params.q ? "common.noResultsHint" : "sh.noneHint")} />
        </Panel>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sheets.map((sheet) => (
            <li key={sheet.id}>
              <article className="panel sheet-card">
                <h2 className="flex items-start gap-2.5 text-[14px]">
                  <Table2 size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                  <Link href={`/sheets/${sheet.id}`} className="stretched flex-1">
                    {sheet.title}
                  </Link>
                  {sheet.visibility === "private" ? <Lock size={14} className="mt-1 shrink-0 text-muted" aria-label={t("vis.private")} /> : null}
                </h2>
                <p className="line-clamp-2 text-[13px] text-muted">{sheet.description || sheet.columns.map((column) => column.name).join(", ")}</p>
                <p className="mt-auto flex justify-between gap-3 text-[13px] text-muted">
                  <span>{t("sh.rows", { count: sheet.rowCount })}</span>
                  <Time value={sheet.updatedAt} style="relative" />
                </p>
              </article>
            </li>
          ))}
        </ul>
      )}
      <Pager path="/sheets" params={params} list={list} t={t} />
    </div>
  );
}
