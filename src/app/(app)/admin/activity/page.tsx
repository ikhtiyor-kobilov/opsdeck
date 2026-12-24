import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { FilterBar } from "@/components/filter-bar";
import { Time } from "@/components/time";
import { Avatar, EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listMemberOptions } from "@/lib/ops/queries";
import { listActivity } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { localizeRecord } from "@/lib/record-texts";
import { dayKey } from "@/lib/time";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.activity") };
}

const ENTITIES = ["runbook", "run", "service", "incident", "alert", "change", "task", "note", "document", "sheet", "file", "reminder", "user", "session", "token", "rbac", "settings", "integration", "escalation", "webhook"];

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ q?: string; actor?: string; entity?: string; before?: string }> }) {
  const [{ t, locale }, params, user] = await Promise.all([getI18n(), searchParams, requireUser()]);
  if (!canWrite(user, "team:manage")) redirect("/admin");
  const [{ rows, next }, members] = await Promise.all([listActivity(params), listMemberOptions()]);
  const days = [...Map.groupBy(rows, ({ entry }) => dayKey(entry.createdAt, user.timezone))];
  const older = new URLSearchParams(Object.entries(params).filter(([key, value]) => key !== "before" && value) as [string, string][]);
  if (next) older.set("before", String(next));

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.activity")}
        description={t("act.description")}
        actions={
          <a href="/api/export/activity" className="btn btn-ghost" download>
            <Download size={16} /> CSV
          </a>
        }
      />
      <FilterBar
        placeholder={t("act.search")}
        ignore={["before"]}
        filters={[
          { key: "actor", label: t("act.who"), options: [{ value: "", label: t("act.anyone"), empty: true }, { value: "system", label: t("common.system") }, ...members.map((member) => ({ value: String(member.id), label: member.name }))] },
          { key: "entity", label: t("act.what"), options: [{ value: "", label: t("act.anything"), empty: true }, ...ENTITIES.map((entity) => ({ value: entity, label: t(`act.entity.${entity}`) }))] },
        ]}
      />
      <Panel>
        {rows.length === 0 ? <EmptyState title={t("common.noResults")} description={t("common.noResultsHint")} /> : null}
        {days.map(([day, entries]) => (
          <section key={day}>
            <h2 className="label border-b border-line bg-surface-2/60 px-4 py-1.5">
              <Time value={entries[0]!.entry.createdAt} style="day" />
            </h2>
            <ul className="divide-y divide-line border-b border-line">
              {entries.map(({ entry, accent }) => (
                <li key={entry.id} className="flex items-baseline gap-3 px-4 py-2 text-[14.5px]">
                  <Time value={entry.createdAt} style="time" className="figure w-12 shrink-0 text-[13.5px] text-muted" />
                  {entry.actorId ? <Avatar name={entry.actorName} accent={accent} size={22} className="self-center" /> : <span className="lamp mx-1.5 self-center" />}
                  <p className="min-w-0 flex-1 break-words">
                    <span className="font-medium">{entry.actorName && entry.actorName !== "system" ? entry.actorName : t("common.system")}</span> {localizeRecord(entry.summary, locale, t)}
                  </p>
                  <span className="shrink-0 text-[13.5px] text-muted max-sm:hidden">{t(`act.entity.${entry.entity}`)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Panel>
      {next ? (
        <Link href={`/admin/activity?${older}`} className="btn btn-ghost">
          {t("common.older")}
        </Link>
      ) : null}
    </div>
  );
}
