import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { FileActions, FileDrop } from "@/components/file-manager";
import { FilterBar } from "@/components/filter-bar";
import { Pager } from "@/components/pager";
import { Time } from "@/components/time";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listFiles } from "@/lib/knowledge/queries";
import { pageOf } from "@/lib/paging";
import { hasPermission } from "@/lib/rbac";
import { formatBytes } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.files") };
}

export default async function FilesPage({ searchParams }: { searchParams: Promise<{ q?: string; type?: string; page?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("files")]);
  const list = await listFiles(params, { page: pageOf(params.page) });
  const files = list.rows;
  const filtered = Boolean(params.q || params.type);
  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.files")} description={t("fl.description")} />
      {hasPermission(user.role, "document:write") ? <FileDrop /> : null}
      <FilterBar
        placeholder={t("fl.search")}
        filters={[{ key: "type", label: t("fl.type"), options: [{ value: "", label: t("fl.anyType"), empty: true }, { value: "image", label: t("fl.images") }, { value: "other", label: t("fl.other") }] }]}
      />
      {files.length === 0 ? (
        <Panel>
          <EmptyState title={t(filtered ? "common.noResults" : "fl.none")} description={t(filtered ? "common.noResultsHint" : "fl.noneHint")} />
        </Panel>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {files.map((file) => {
            const url = `/api/files/${file.key}`;
            const image = file.mimeType.startsWith("image/");
            return (
              <li key={file.id} className="panel flex flex-col overflow-hidden">
                <a href={url} target="_blank" rel="noopener noreferrer" className="file-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element -- behind the session, next/image is off */}
                  {image ? <img src={url} alt={file.name} loading="lazy" /> : <FileText size={34} className="text-muted" aria-label={file.name} />}
                </a>
                <div className="space-y-2.5 p-3.5">
                  <div>
                    <p className="truncate text-[14px] font-medium" title={file.name}>
                      {file.name}
                    </p>
                    <p className="truncate text-[13px] text-muted">
                      {formatBytes(file.size)}, {file.ownerName ? `${file.ownerName}, ` : ""}
                      <Time value={file.createdAt} style="relative" />
                    </p>
                  </div>
                  <FileActions url={url} name={file.name} image={image} canDelete={file.ownerId === user.id || hasPermission(user.role, "content:delete")} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pager path="/files" params={params} list={list} t={t} />
    </div>
  );
}
