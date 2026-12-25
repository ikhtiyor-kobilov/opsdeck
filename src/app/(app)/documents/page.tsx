import type { Metadata } from "next";
import Link from "next/link";
import { Lock, Pin, Plus } from "lucide-react";
import { FilterBar } from "@/components/filter-bar";
import { Pager } from "@/components/pager";
import { Time } from "@/components/time";
import { Chip, EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { PAPER_KINDS } from "@/lib/knowledge/options";
import { listFolders, listPapers } from "@/lib/knowledge/queries";
import { pageOf } from "@/lib/paging";
import { hasPermission } from "@/lib/rbac";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.documents") };
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; folder?: string; page?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("documents")]);
  const [list, folders] = await Promise.all([listPapers(user.id, params, { page: pageOf(params.page) }), listFolders(user.id)]);
  const papers = list.rows;
  const canCreate = hasPermission(user.role, "document:write");
  const filtered = Boolean(params.q || params.kind || params.folder);
  const create = (
    <Link href="/documents/new" className="btn btn-primary">
      <Plus size={16} /> {t("doc.new")}
    </Link>
  );
  const tab = (kind: string) => {
    const query = new URLSearchParams(Object.entries({ ...params, kind, page: undefined }).filter(([, value]) => value) as [string, string][]);
    return query.size ? `/documents?${query}` : "/documents";
  };

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.documents")} description={t("doc.description")} actions={canCreate ? create : null} />
      <nav className="tabs" aria-label={t("doc.kind")}>
        {["", ...PAPER_KINDS].map((kind) => (
          <Link key={kind} href={tab(kind)} className="tab" aria-current={(params.kind ?? "") === kind ? "page" : undefined}>
            {t(kind ? `doc.kind.${kind}` : "common.all")}
          </Link>
        ))}
      </nav>
      <FilterBar
        placeholder={t("doc.search")}
        filters={folders.length > 0 ? [{ key: "folder", label: t("doc.folder"), options: [{ value: "", label: t("doc.anyFolder"), empty: true }, ...folders.map((folder) => ({ value: folder, label: folder }))] }] : []}
      />
      <Panel>
        {papers.length === 0 ? (
          <EmptyState title={t(filtered ? "common.noResults" : "doc.none")} description={t(filtered ? "common.noResultsHint" : "doc.noneHint")} action={canCreate && !filtered ? create : null} />
        ) : (
          <ul className="divide-y divide-line">
            {papers.map((paper) => (
              <li key={paper.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 transition-colors hover:bg-surface-2">
                <div className="min-w-0 flex-1 basis-72">
                  <Link href={`/documents/${paper.id}`} className="flex items-center gap-2 text-[14px] font-medium hover:underline">
                    {paper.pinned ? <Pin size={14} className="shrink-0 text-accent" aria-label={t("note.pinned")} /> : null}
                    {paper.title}
                    {paper.visibility === "private" ? <Lock size={14} className="shrink-0 text-muted" aria-label={t("vis.private")} /> : null}
                  </Link>
                  <p className="truncate text-[13px] text-muted">{[paper.folder, ...paper.tags].filter(Boolean).join(", ")}</p>
                </div>
                <Chip className="bg-surface-2 text-ink">{t(`doc.kind.${paper.kind}`)}</Chip>
                <p className="text-right text-[13px] text-muted sm:w-44">
                  {paper.updatedByName ? `${paper.updatedByName}, ` : ""}
                  <Time value={paper.updatedAt} style="relative" />
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Pager path="/documents" params={params} list={list} t={t} />
    </div>
  );
}
