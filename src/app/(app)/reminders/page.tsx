import type { Metadata } from "next";
import Link from "next/link";
import { Pager } from "@/components/pager";
import { NewReminder, ReminderRow } from "@/components/reminder-manager";
import { Time } from "@/components/time";
import { SectionTabs } from "@/components/section-tabs";
import { EmptyState, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listReminders } from "@/lib/queries";
import { pageOf } from "@/lib/paging";
import { canWrite } from "@/lib/rbac";
import { getSettings, telegramConfigured } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.reminders") };
}

export default async function RemindersPage({ searchParams }: { searchParams: Promise<{ page?: string; done?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("reminders")]);
  const [{ open, done }, settings] = await Promise.all([listReminders(user.id, { page: pageOf(params.page) }, { page: pageOf(params.done), size: 12 }), getSettings()]);
  const telegramReady = telegramConfigured(settings) && Boolean(user.telegramChatId);
  const canManage = canWrite(user, "reminder:manage");
  const now = new Date();

  return (
    <div className="max-w-[980px] space-y-4">
      <PageHeader title={t("nav.reminders")} description={t("rem.description")} />
      <SectionTabs section="reminders" />
      {canManage ? <NewReminder telegramReady={telegramReady} /> : null}
      {canManage && !telegramReady ? (
        <p className="text-[14px] text-muted">
          {t("rem.telegramOff")}{" "}
          <Link href="/settings?tab=notifications" className="link">
            {t("nav.settings")}
          </Link>
        </p>
      ) : null}
      <Panel as="section">
        {open.total === 0 ? (
          <EmptyState title={t("rem.none")} description={t("rem.noneHint")} />
        ) : (
          <ul className="divide-y divide-line">
            {open.rows.map((reminder) => (
              <ReminderRow key={reminder.id} reminder={reminder} ringing={(reminder.snoozedUntil ?? reminder.dueAt) <= now} canManage={canManage} />
            ))}
          </ul>
        )}
      </Panel>
      <Pager path="/reminders" params={params} list={open} t={t} />
      {done.total > 0 ? (
        <Panel as="section">
          <PanelHeader title={t("rem.done")} />
          <ul className="divide-y divide-line">
            {done.rows.map((reminder) => (
              <li key={reminder.id} className="flex items-center gap-4 px-4 py-2.5 text-[14px] text-muted">
                <span className="min-w-0 flex-1 truncate line-through">{reminder.title}</span>
                <Time value={reminder.doneAt} />
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      <Pager path="/reminders" params={params} list={done} name="done" t={t} />
    </div>
  );
}
