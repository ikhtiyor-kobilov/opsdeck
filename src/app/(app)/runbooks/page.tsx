import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Clock, GitBranch, Play, Plus, Tag, User } from "lucide-react";
import { Chip, EmptyState, PageHeader, Panel } from "@/components/ui";
import { FilterBar } from "@/components/filter-bar";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { listRunbooks, listServiceOptions } from "@/lib/queries";
import { RUNBOOK_STATUS, cn, relativeTime } from "@/lib/utils";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "Runbooks" };
export const dynamic = "force-dynamic";

export default async function RunbooksPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; service?: string; tag?: string }>;
}) {
  const { t } = await getI18n();
  const params = await searchParams;
  const [user, runbooks, services] = await Promise.all([
    getCurrentUser(),
    listRunbooks(params),
    listServiceOptions(),
  ]);

  const grouped = runbooks.reduce<Record<string, typeof runbooks>>((acc, runbook) => {
    const key = runbook.category || "Uncategorised";
    acc[key] = acc[key] ?? [];
    acc[key].push(runbook);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.knowledge")}
        title={t("rb.title")}
        description={t("rb.description")}
        actions={
          canWrite(user) ? (
            <Link href="/runbooks/new" className="btn btn-primary">
              <Plus size={15} /> New runbook
            </Link>
          ) : null
        }
      />

      <Panel className="p-4">
        <FilterBar
          placeholder="Search titles, summaries and body content…"
          filters={[
            {
              key: "status",
              label: "Status",
              options: [
                { value: "all", label: "All statuses" },
                { value: "published", label: "Published" },
                { value: "draft", label: "Drafts" },
                { value: "deprecated", label: "Deprecated" },
              ],
            },
            {
              key: "service",
              label: "Service",
              options: [
                { value: "all", label: "All services" },
                ...services.map((s) => ({ value: s.slug, label: s.name })),
              ],
            },
          ]}
        />
      </Panel>

      {runbooks.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<BookOpen size={20} />}
            title={t("rb.noMatch")}
            description={t("rb.noMatchDesc")}
            action={
              canWrite(user) ? (
                <Link href="/runbooks/new" className="btn btn-primary btn-sm">
                  <Plus size={14} /> Write a runbook
                </Link>
              ) : null
            }
          />
        </Panel>
      ) : (
        <div className="space-y-7">
          {Object.entries(grouped).map(([category, items]) => (
            <section key={category}>
              <div className="mb-3 flex items-center gap-3">
                <h2 className="text-[15px] font-semibold text-ink">{category}</h2>
                <span className="h-px flex-1 bg-line" />
                <span className="label">{items.length} runbooks</span>
              </div>
              <div className="stagger grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {items.map((runbook) => (
                  <Link
                    key={runbook.id}
                    href={`/runbooks/${runbook.slug}`}
                    className="panel panel-hover group flex flex-col p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-[15px] leading-snug font-semibold text-ink transition group-hover:text-accent">
                        {runbook.title}
                      </h3>
                      <Chip className={RUNBOOK_STATUS[runbook.status].className}>
                        {RUNBOOK_STATUS[runbook.status].label}
                      </Chip>
                    </div>
                    <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-muted">
                      {runbook.summary ?? "No summary yet."}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {runbook.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[10.5px] text-faint ring-1 ring-line"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-line/70 pt-3.5 text-[11px] text-faint">
                      <span className="flex items-center gap-1.5 font-mono">
                        <User size={12} /> {runbook.authorName ?? "unknown"}
                      </span>
                      <span className="flex items-center gap-2.5 font-mono">
                        <span className="flex items-center gap-1">
                          <Clock size={12} /> {runbook.estimatedMinutes}m
                        </span>
                        <span className="flex items-center gap-1">
                          <Play size={12} /> {runbook.runCount}
                        </span>
                        <span className="flex items-center gap-1">
                          <GitBranch size={12} /> v{runbook.version}
                        </span>
                      </span>
                    </div>
                    <p className="mt-2 font-mono text-[10px] text-faint">
                      {runbook.serviceName ? `${runbook.serviceName} · ` : ""}
                      updated {relativeTime(runbook.updatedAt)}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {params.tag ? (
        <p className={cn("label flex items-center gap-2")}>
          <Tag size={12} /> filtered by #{params.tag}
        </p>
      ) : null}
    </div>
  );
}
