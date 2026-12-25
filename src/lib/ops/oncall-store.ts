import { and, asc, eq, gt, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { onCallOverrides, onCallSchedules, services, users, type OnCallSchedule } from "@/db/schema";
import { background } from "@/lib/background";
import { baseUrl } from "@/lib/base-url";
import { notifyUsers } from "@/lib/notifications";
import { coverageGaps, finalSchedule, onDutyAt, type Shift } from "@/lib/ops/oncall";
import { getSettings } from "@/lib/settings";
import { escapeHtml, sayIn, sendTelegramMessage, wantsTelegram } from "@/lib/telegram";
import { formatInZone } from "@/lib/time";

const DAY_MS = 86_400_000;
/** Longest rotation step, so the current shift is always seen up to its end. */
const LOOK_AROUND_MS = 31 * DAY_MS;

const activeIds = async () => new Set((await db.select({ id: users.id }).from(users).where(eq(users.active, true))).map((row) => row.id));

function overridesBetween(from: Date, to: Date, scheduleIds: number[]) {
  return db
    .select()
    .from(onCallOverrides)
    .where(and(inArray(onCallOverrides.scheduleId, scheduleIds), lt(onCallOverrides.startsAt, to), gt(onCallOverrides.endsAt, from)))
    .orderBy(asc(onCallOverrides.id));
}

export async function loadSchedules(from: Date, to: Date, only?: number) {
  const schedules = await db.select().from(onCallSchedules).where(only ? eq(onCallSchedules.id, only) : undefined).orderBy(asc(onCallSchedules.name));
  if (schedules.length === 0) return [];
  const [active, overrides] = await Promise.all([activeIds(), overridesBetween(from, to, schedules.map((schedule) => schedule.id))]);
  return schedules.map((schedule) => {
    const own = overrides.filter((override) => override.scheduleId === schedule.id);
    const shifts = finalSchedule(schedule, own, from, to, (id) => active.has(id));
    return { schedule, overrides: own, shifts, gaps: coverageGaps(shifts, from, to) };
  });
}
export type LoadedSchedule = Awaited<ReturnType<typeof loadSchedules>>[number];

/** The person on duty in each schedule right now, with the end of their shift and who follows. */
export async function onCallNow(now = new Date(), only?: number) {
  const loaded = await loadSchedules(new Date(now.getTime() - LOOK_AROUND_MS), new Date(now.getTime() + LOOK_AROUND_MS), only);
  return loaded.map(({ schedule, shifts }) => {
    const current = onDutyAt(shifts, now);
    return { schedule, current, next: shifts.find((shift) => shift.start >= (current?.end ?? now) && (shift.userId !== current?.userId || shift.start > current.end)) ?? null };
  });
}

/** Whom to page for a schedule. Null when nobody is on duty. */
export async function onDutyUser(scheduleId: number): Promise<number | null> {
  return (await onCallNow(new Date(), scheduleId))[0]?.current?.userId ?? null;
}

/** Services paged through each schedule. */
export async function servicesOfSchedules() {
  const rows = await db.select({ id: services.id, name: services.name, slug: services.slug, scheduleId: services.scheduleId }).from(services).orderBy(asc(services.name));
  return Map.groupBy(rows.filter((row) => row.scheduleId !== null), (row) => row.scheduleId!);
}

async function tellNewcomer(schedule: OnCallSchedule, shift: Shift) {
  const until = (timeZone: string, locale: string) => formatInZone(shift.end, timeZone, "datetime", locale);
  const [person] = await db.select().from(users).where(eq(users.id, shift.userId));
  if (!person) return;
  await notifyUsers([person.id], (t, locale) => ({ kind: "alert", title: t("oc.youAreOn", { schedule: schedule.name }), body: t("oc.until", { time: until(person.timezone, locale) }), href: `/oncall?schedule=${schedule.id}`, icon: "alert" }));
  background("on-call telegram", async () => {
    const { telegram } = await getSettings();
    if (!telegram.botToken || !(await wantsTelegram(person, "alerts"))) return;
    const say = sayIn(person.locale);
    await sendTelegramMessage(person.telegramChatId!, [`<b>${escapeHtml(say("oc.youAreOn", { schedule: schedule.name }))}</b>`, say("oc.until", { time: until(person.timezone, person.locale) }), escapeHtml(`${baseUrl()}/oncall`)].join("\n"));
  });
}

/** Tells people that their shift has begun. The stored user id is the claim, so nobody hears it twice. */
export async function sweepHandoffs() {
  for (const { schedule, current } of await onCallNow()) {
    const userId = current?.userId ?? null;
    if (userId === schedule.currentUserId) continue;
    const [claimed] = await db
      .update(onCallSchedules)
      .set({ currentUserId: userId })
      .where(and(eq(onCallSchedules.id, schedule.id), schedule.currentUserId === null ? undefined : eq(onCallSchedules.currentUserId, schedule.currentUserId)))
      .returning({ id: onCallSchedules.id });
    if (claimed && current) await tellNewcomer(schedule, current);
  }
}

export const loadScheduleOptions = () => db.select({ id: onCallSchedules.id, name: onCallSchedules.name }).from(onCallSchedules).orderBy(asc(onCallSchedules.name));
