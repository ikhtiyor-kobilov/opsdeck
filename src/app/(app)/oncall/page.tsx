import type { Metadata } from "next";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { ActionButton } from "@/components/form";
import { EditSchedule, NewSchedule, ShiftActions } from "@/components/oncall-manager";
import { SectionLink } from "@/components/section-link";
import { Time } from "@/components/time";
import { Avatar, EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { hoursPerPerson, onDutyAt, type Shift } from "@/lib/ops/oncall";
import { loadSchedules, servicesOfSchedules } from "@/lib/ops/oncall-store";
import { listMemberOptions } from "@/lib/ops/queries";
import { hasPermission } from "@/lib/rbac";
import { formatInZone, startOfLocalDay } from "@/lib/time";
import { ACCENTS, cn, initials } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.oncall") };
}

const DAYS = 14;
const LOAD_DAYS = 28;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export default async function OnCallPage() {
  const [{ t, locale }, user] = await Promise.all([getI18n(), requireSection("oncall")]);
  const now = new Date();
  const zone = user.timezone;
  const from = startOfLocalDay(now, zone);
  const [schedules, members, services] = await Promise.all([loadSchedules(new Date(from.getTime() - 31 * DAY_MS), startOfLocalDay(now, zone, LOAD_DAYS)), listMemberOptions(), servicesOfSchedules()]);
  const days = Array.from({ length: DAYS + 1 }, (_, index) => startOfLocalDay(now, zone, index));
  const to = days[DAYS]!;
  const canManage = hasPermission(user.role, "oncall:manage");
  const canOverride = hasPermission(user.role, "oncall:override");
  const person = (id?: number) => members.find((member) => member.id === id);
  const place = (start: Date, end: Date) => {
    const left = Math.max(0, (start.getTime() - from.getTime()) / (to.getTime() - from.getTime()));
    const right = Math.min(1, (end.getTime() - from.getTime()) / (to.getTime() - from.getTime()));
    return { left: `${left * 100}%`, width: `${(right - left) * 100}%` };
  };
  const inView = <T extends { start: Date; end: Date }>(list: T[]) => list.filter((item) => item.end > from && item.start < to);

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.oncall")} description={t("oc.description")} actions={canManage ? <NewSchedule members={members} /> : null} />
      {schedules.length === 0 ? (
        <Panel>
          <EmptyState title={t("oc.none")} description={t("oc.noneHint")} />
        </Panel>
      ) : null}
      {schedules.map(({ schedule, shifts, gaps, overrides }) => {
        const current = onDutyAt(shifts, now);
        const upcoming = shifts.filter((shift) => shift.start > now && shift.start < to);
        // After a gap the same person coming back is the next one too.
        const next = upcoming.find((shift) => shift.userId !== current?.userId || shift.start > current.end);
        const ahead = inView(gaps).filter((gap) => gap.end > now);
        const load = [...hoursPerPerson(shifts.flatMap((shift): Shift[] => (shift.end > now ? [{ ...shift, start: shift.start < now ? now : shift.start }] : [])))].sort((a, b) => b[1] - a[1]);
        const most = Math.max(1, ...load.map(([, hours]) => hours));
        const covered = services.get(schedule.id) ?? [];
        const changes = overrides.filter((override) => override.endsAt > now);
        return (
          <Panel as="section" key={schedule.id}>
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <h2 className="text-[16px]">{schedule.name}</h2>
                <p className="mt-0.5 text-[13px] text-muted">{[schedule.description, schedule.timezone].filter(Boolean).join(". ")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canOverride ? <ShiftActions scheduleId={schedule.id} members={members} me={user.id} mine={current?.userId === user.id} until={current?.end.toISOString() ?? null} /> : null}
                {canManage ? <EditSchedule schedule={schedule} members={members} /> : null}
              </div>
            </div>

            <div className="grid gap-px bg-line sm:grid-cols-2">
              <div className="flex items-center gap-3 bg-surface px-4 py-3">
                {current ? <Avatar name={person(current.userId)?.name} accent={person(current.userId)?.accent} size={36} /> : <TriangleAlert size={24} className="text-danger" />}
                <div className="min-w-0">
                  <p className="text-[13px] text-muted">{t("oc.now")}</p>
                  <p className={cn("truncate text-[16px] font-semibold", !current && "text-danger")}>{current ? person(current.userId)?.name : t("oc.nobody")}</p>
                </div>
                {current ? (
                  <p className="ml-auto text-right text-[13px] text-muted">
                    {t("ch.until")} <Time value={current.end} />
                  </p>
                ) : null}
              </div>
              <div className="flex items-center gap-3 bg-surface px-4 py-3">
                {next ? <Avatar name={person(next.userId)?.name} accent={person(next.userId)?.accent} size={36} /> : null}
                <div className="min-w-0">
                  <p className="text-[13px] text-muted">{t("oc.next")}</p>
                  <p className="truncate text-[14px] font-medium">{next ? person(next.userId)?.name : "–"}</p>
                </div>
                {next ? <Time value={next.start} className="ml-auto text-[13px] text-muted" /> : null}
              </div>
            </div>

            {ahead.length > 0 ? (
              <p className="flex items-start gap-2 border-t border-line px-4 py-2.5 text-[14px] text-danger">
                <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                <span>
                  {t("oc.gaps", { hours: Math.round(ahead.reduce((sum, gap) => sum + (Math.min(gap.end.getTime(), to.getTime()) - Math.max(gap.start.getTime(), now.getTime())) / HOUR_MS, 0)) })} <Time value={ahead[0]!.start < now ? now : ahead[0]!.start} /> – <Time value={ahead[0]!.end} />
                </span>
              </p>
            ) : null}

            <div className="hidden border-t border-line px-4 py-4 md:block" aria-hidden>
              <div className="relative mb-1.5 h-5 text-[12px] text-muted">
                {days.slice(0, DAYS).map((day, index) => (
                  <span key={index} className={cn("absolute", index === 0 && "font-semibold text-ink")} style={{ left: `${(index / DAYS) * 100}%` }}>
                    {formatInZone(day, zone, "day", locale)}
                  </span>
                ))}
              </div>
              <div className="lane">
                {inView(shifts).map((shift) => (
                  <span key={`${shift.start.getTime()}`} className={cn("shift", ACCENTS[person(shift.userId)?.accent ?? "cyan"])} style={place(shift.start, shift.end)} title={`${person(shift.userId)?.name ?? ""}: ${formatInZone(shift.start, zone)} – ${formatInZone(shift.end, zone)}`}>
                    {shift.end.getTime() - shift.start.getTime() < DAY_MS ? initials(person(shift.userId)?.name) : <span className="truncate">{person(shift.userId)?.name}</span>}
                  </span>
                ))}
                {inView(gaps).map((gap) => (
                  <span key={`gap-${gap.start.getTime()}`} className="shift" data-gap="true" style={place(gap.start, gap.end)} title={`${t("oc.nobody")}: ${formatInZone(gap.start, zone)} – ${formatInZone(gap.end, zone)}`} />
                ))}
                <span className="absolute -inset-y-1 w-0.5 bg-accent" style={{ left: place(now, now).left }} />
              </div>
            </div>

            <div className="grid divide-line border-t border-line max-lg:divide-y lg:grid-cols-3 lg:divide-x">
              <details open className="px-4 py-3">
                <summary className="label cursor-pointer">{t("oc.shifts")}</summary>
                <ul className="mt-2 space-y-1.5 text-[14px]">
                  {upcoming.slice(0, 6).map((shift) => (
                    <li key={shift.start.getTime()} className="flex justify-between gap-3">
                      <span className="truncate">{person(shift.userId)?.name}</span>
                      <span className="shrink-0 text-[13px] text-muted">
                        <Time value={shift.start} /> – <Time value={shift.end} />
                      </span>
                    </li>
                  ))}
                  {upcoming.length === 0 ? <li className="text-muted">–</li> : null}
                </ul>
                {changes.length > 0 ? (
                  <>
                    <p className="label mt-4">{t("oc.overrides")}</p>
                    <ul className="mt-2 space-y-2 text-[14px]">
                      {changes.map((override) => (
                        <li key={override.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span className="min-w-0">
                            {person(override.userId)?.name}
                            <span className="block text-[13px] text-muted">
                              <Time value={override.startsAt} /> – <Time value={override.endsAt} />
                              {override.reason ? `, ${override.reason}` : ""}
                            </span>
                          </span>
                          {canOverride ? (
                            <ActionButton url={`/api/oncall/${schedule.id}/overrides/${override.id}`} method="DELETE" confirm={t("common.deleteAsk")}>
                              {t("common.remove")}
                            </ActionButton>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </details>
              <div className="px-4 py-3">
                <h3 className="label">{t("oc.load", { count: LOAD_DAYS })}</h3>
                <ul className="mt-2 space-y-2 text-[14px]">
                  {load.map(([id, hours]) => (
                    <li key={id}>
                      <span className="flex justify-between gap-3">
                        <span className="truncate">{person(id)?.name}</span>
                        <span className="figure text-[13px] text-muted">{t("oc.hours", { count: Math.round(hours) })}</span>
                      </span>
                      <span className="meter mt-1">
                        <span style={{ width: `${(hours / most) * 100}%` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="px-4 py-3">
                <h3 className="label">{t("oc.services")}</h3>
                {covered.length === 0 ? (
                  <p className="mt-2 text-[14px] text-muted">
                    {t("oc.noServices")}{" "}
                    <SectionLink href="/services" className="link">
                      {t("nav.services")}
                    </SectionLink>
                  </p>
                ) : (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {covered.map((service) => (
                      <li key={service.id}>
                        <Link href={`/services/${service.slug}`} className="chip bg-surface-2 ring-1 ring-line-strong/60 hover:ring-line-strong">
                          {service.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}
