import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuroraScene } from "@/components/aurora-scene";
import { SectionIcon } from "@/components/section-icon";
import { Time } from "@/components/time";
import { Meter, Panel, PanelHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { getDeck, getPulse } from "@/lib/ops/queries";
import type { SectionKey } from "@/lib/sections";
import { getSettings, sectionsFor } from "@/lib/settings";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.deck") };
}

export default async function DeckPage() {
  const [user, { t }, settings] = await Promise.all([requireUser(), getI18n(), getSettings()]);
  const open = await sectionsFor(user.role);
  const [deck, pulse] = await Promise.all([getDeck(user.id, open), getPulse(user.id, open)]);
  const now = new Date();
  const panel = (section: SectionKey, title: string, none: string, rows: ReactNode[]) =>
    open.has(section) ? (
      <Panel as="section">
        <PanelHeader
          title={title}
          action={
            <Link href={`/${section}`} className="btn btn-ghost btn-sm">
              {t("common.viewAll")}
            </Link>
          }
        />
        {rows.length === 0 ? <p className="px-4 py-4 text-[14px] text-muted">{none}</p> : <ul className="divide-y divide-line">{rows}</ul>}
      </Panel>
    ) : null;

  return (
    <div className="space-y-5">
      <section className="deck-hero -mt-5! sm:-mt-7!">
        <AuroraScene variant="hero" effects={user.preferences.effects ?? settings.effects} />
        <div>
          <h1 className="text-[clamp(20px,2vw,24px)]">{t("nav.deck")}</h1>
          <p className="mt-1.5 flex items-center gap-2.5 text-[14px]">
            <span className={cn("beacon", pulse.overdue > 0 && "bg-fire")} />
            {pulse.overdue > 0 ? t("deck.overdue", { count: pulse.overdue }) : pulse.tasks > 0 ? t("deck.open", { count: pulse.tasks }) : t("deck.calm")}
          </p>
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {panel(
            "tasks", t("deck.tasks"), t("deck.noTasks"),
            deck.tasks.map((task) => (
              <li key={task.id}>
                <Link href={`/tasks?open=${task.id}`} className="row">
                  <span className="figure w-6 text-[13px] text-muted">{task.priority.toUpperCase()}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{task.title}</span>
                  {task.dueAt ? <Time value={task.dueAt} style="relative" className={cn("text-[13px]", task.dueAt < now ? "text-danger" : "text-muted")} /> : null}
                </Link>
              </li>
            )),
          )}
          {panel(
            "reminders", t("deck.reminders"), t("deck.noReminders"),
            deck.reminders.map((reminder) => (
              <li key={reminder.id}>
                <Link href="/reminders" className="row">
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{reminder.title}</span>
                  <Time value={reminder.dueAt} style="relative" className={cn("text-[13px]", reminder.dueAt < now ? "text-danger" : "text-muted")} />
                </Link>
              </li>
            )),
          )}
        </div>
        <div className="space-y-4">
          {deck.running.length > 0
            ? panel(
                "runbooks", t("deck.running"), "",
                deck.running.map((run) => {
                  const done = run.steps.filter((step) => step.done).length;
                  return (
                    <li key={run.id}>
                      <Link href={`/runbooks/${run.slug}`} className="row">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium">{run.title}</span>
                          <span className="block text-[13px] text-muted">
                            {run.startedByName ? `${run.startedByName}, ` : ""}
                            <Time value={run.startedAt} style="relative" />
                          </span>
                        </span>
                        <Meter value={run.steps.length ? done / run.steps.length : 0} label={t("rb.stepCount", { count: run.steps.length })} className="w-28 shrink-0" />
                        <span className="figure w-12 text-right text-[13px]">
                          {done}/{run.steps.length}
                        </span>
                      </Link>
                    </li>
                  );
                }),
              )
            : null}
          <Panel as="section">
            <PanelHeader title={t("deck.recent")} />
            {deck.recent.length === 0 ? <p className="px-4 py-4 text-[14px] text-muted">{t("deck.noRecent")}</p> : null}
            <ul className="divide-y divide-line">
              {deck.recent.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="row">
                    <SectionIcon section={item.section} className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{item.title}</span>
                    <Time value={item.updatedAt} style="relative" className="text-[13px] text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
