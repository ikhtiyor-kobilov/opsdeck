import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { ChangeCalendar } from "@/components/change-calendar";
import { NewChange } from "@/components/change-form";
import { FilterBar } from "@/components/filter-bar";
import { Time } from "@/components/time";
import { Chip, EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listChanges, listMemberOptions } from "@/lib/ops/queries";
import { listServiceOptions } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { dayKey, startOfLocalDay } from "@/lib/time";
import { CHANGE_STATUS, RISK } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.changes") };
}

const DAYS = 14;

export default async function ChangesPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string }> }) {
  const [{ t, locale }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("changes")]);
  const now = new Date();
  const [changes, live, services, members] = await Promise.all([listChanges(params), listChanges(), listServiceOptions(), listMemberOptions()]);
  const days = Array.from({ length: DAYS + 1 }, (_, i) => startOfLocalDay(now, user.timezone, i));
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value) as [string, string][]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("nav.changes")}
        description={t("ch.description")}
        actions={
          <>
            <a href={`/api/export/changes?${query}`} className="btn btn-ghost" download>
              <Download size={16} /> CSV
            </a>
            {canWrite(user, "change:request") ? <NewChange services={services} members={members} /> : null}
          </>
        }
      />
      <ChangeCalendar
        title={t("ch.nextDays", { count: DAYS })}
        empty={t("ch.calendarEmpty")}
        locale={locale}
        timeZone={user.timezone}
        days={days.slice(0, DAYS).map((day) => ({ key: dayKey(day, user.timezone), start: day }))}
        end={days[DAYS]!}
        now={now}
        changes={live.filter((change) => change.plannedEnd > days[0]! && change.plannedStart < days[DAYS]!)}
      />
      <FilterBar
        placeholder={t("ch.search")}
        filters={[
          {
            key: "view",
            label: t("common.status"),
            options: [{ value: "", label: t("ch.viewOpen"), empty: true }, { value: "approval", label: t("ch.viewApproval") }, { value: "closed", label: t("ch.viewClosed") }, { value: "all", label: t("common.all") }],
          },
        ]}
      />
      <Panel className="overflow-x-auto">
        {changes.length === 0 ? (
          <EmptyState title={query.size ? t("common.noResults") : t("ch.none")} description={query.size ? t("common.noResultsHint") : t("ch.noneHint")} />
        ) : (
          <table data-fold className="table md:min-w-[820px]">
            <thead>
              <tr>
                <th className="extra">{t("ch.ref")}</th>
                <th>{t("ch.title")}</th>
                <th>{t("ch.window")}</th>
                <th className="extra">{t("ch.risk")}</th>
                <th className="extra">{t("ch.implementer")}</th>
                <th>{t("common.status")}</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((change) => (
                <tr key={change.id}>
                  <td className="extra figure whitespace-nowrap text-[13.5px]">{change.ref}</td>
                  <td className="max-w-[380px]">
                    <Link href={`/changes/${change.id}`} className="block font-medium hover:underline">
                      {change.title}
                    </Link>
                    <span className="block truncate text-[13px] text-muted max-md:hidden">{[t(`ch.kind.${change.kind}`), ...change.serviceNames].filter(Boolean).join(", ")}</span>
                  </td>
                  <td className="md:whitespace-nowrap">
                    <Time value={change.plannedStart} />
                    <span className="block text-[13px] text-muted">
                      {t("ch.until")} <Time value={change.plannedEnd} style={dayKey(change.plannedStart, user.timezone) === dayKey(change.plannedEnd, user.timezone) ? "time" : "datetime"} />
                    </span>
                  </td>
                  <td className="extra">
                    <Chip className={RISK[change.risk]}>{t(`ch.risk.${change.risk}`)}</Chip>
                  </td>
                  <td className="extra">{change.implementerName ?? change.requesterName}</td>
                  <td>
                    <Chip className={CHANGE_STATUS[change.status]}>{t(`ch.status.${change.status}`)}</Chip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
