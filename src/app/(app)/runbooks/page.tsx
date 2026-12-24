import type { Metadata } from "next";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { FilterBar } from "@/components/filter-bar";
import { TemplateCards } from "@/components/template-cards";
import { Time } from "@/components/time";
import { TrackChip, TrackIcon } from "@/components/track";
import { Chip, EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { TRACKS } from "@/lib/ops/options";
import { listTemplates } from "@/lib/ops/runbook-templates";
import { listRunbooks, listServiceOptions } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { RUNBOOK_STATUS } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.runbooks") };
}

type Search = { q?: string; status?: string; service?: string; tag?: string; track?: string };

export default async function RunbooksPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [{ t, locale }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("runbooks")]);
  const [runbooks, services] = await Promise.all([listRunbooks(params), listServiceOptions()]);
  const groups = [...Map.groupBy(runbooks, (runbook) => runbook.category)].sort(([a], [b]) => a.localeCompare(b));
  const track = TRACKS.find((value) => value === params.track);
  // A track somebody has not written for yet is an invitation, not a failed search.
  const filtered = Object.entries(params).some(([key, value]) => key !== "track" && Boolean(value));
  const canEdit = canWrite(user);
  const address = (patch: Search) => {
    const query = new URLSearchParams(Object.entries({ ...params, ...patch }).filter(([, value]) => value) as [string, string][]);
    return query.size ? `/runbooks?${query}` : "/runbooks";
  };
  const write = canEdit ? (
    <Link href={track ? `/runbooks/new?track=${track}` : "/runbooks/new"} className="btn btn-primary">
      <Plus size={16} /> {t("rb.new")}
    </Link>
  ) : null;

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.runbooks")} description={track ? t(`track.${track}.hint`) : t("rb.description")} actions={write} />
      <nav aria-label={t("deck.tracks")} className="tabs">
        {[undefined, ...TRACKS].map((value) => (
          <Link key={value ?? "all"} href={address({ track: value })} scroll={false} aria-current={value === track ? "page" : undefined} className="tab">
            {value ? <TrackIcon track={value} size={16} /> : null} {value ? t(`track.${value}`) : t("common.all")}
          </Link>
        ))}
      </nav>
      <FilterBar
        placeholder={t("rb.search")}
        filters={[
          { key: "status", label: t("common.status"), options: [{ value: "all", label: t("inc.anyStatus") }, ...(["published", "draft", "deprecated"] as const).map((value) => ({ value, label: t(`rb.status.${value}`) }))] },
          { key: "service", label: t("common.service"), options: [{ value: "all", label: t("rb.allServices") }, ...services.map((service) => ({ value: service.slug, label: service.name }))] },
        ]}
      />
      {params.tag ? (
        <Link href={address({ tag: undefined })} className="chip w-fit bg-accent text-accent-ink">
          {params.tag} <X size={13} aria-label={t("common.reset")} />
        </Link>
      ) : null}

      {runbooks.length === 0 ? (
        <>
          <Panel>
            <EmptyState title={filtered ? t("common.noResults") : t("rb.none")} description={filtered ? t("common.noResultsHint") : t("rb.noneHint")} action={filtered ? null : write} />
          </Panel>
          {!filtered && canEdit ? <TemplateCards title={t("rb.templatesTitle")} templates={listTemplates(locale).filter((template) => !track || template.track === track)} t={t} /> : null}
        </>
      ) : (
        groups.map(([category, items]) => (
          <section key={category}>
            <h2 className="mb-2 text-[17px]">{category}</h2>
            <Panel>
              <ul className="divide-y divide-line">
                {items.map((runbook) => (
                  <li key={runbook.id}>
                    <Link href={`/runbooks/${runbook.slug}`} className="grid items-center gap-x-6 gap-y-1 px-4 py-3 hover:bg-surface-2 md:grid-cols-[1fr_120px_150px_80px_190px]">
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2 text-[15.5px] font-medium">
                          {runbook.title}
                          {runbook.status !== "published" ? <Chip className={RUNBOOK_STATUS[runbook.status].className}>{t(`rb.status.${runbook.status}`)}</Chip> : null}
                        </span>
                        {runbook.summary ? <span className="block truncate text-[14px] text-muted">{runbook.summary}</span> : null}
                      </span>
                      <span>{runbook.track ? <TrackChip track={runbook.track} label={t(`track.${runbook.track}`)} /> : null}</span>
                      <span className="truncate text-[14px] text-muted">{runbook.serviceName}</span>
                      <span className="text-[14px]">{t("rb.minutes", { count: runbook.estimatedMinutes })}</span>
                      <span className="text-[13px] text-muted">
                        {runbook.lastRunAt ? (
                          <>
                            {t("rb.runs", { count: runbook.runCount })}, <Time value={runbook.lastRunAt} style="relative" />
                          </>
                        ) : (
                          t("rb.neverRun")
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          </section>
        ))
      )}
    </div>
  );
}
