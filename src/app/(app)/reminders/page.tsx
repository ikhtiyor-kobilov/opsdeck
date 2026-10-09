import type { Metadata } from "next";
import { AlarmClock, Bell, Send } from "lucide-react";
import { PageHeader, Stat } from "@/components/ui";
import { SpotlightPanel } from "@/components/motion";
import { ReminderDoneList, ReminderForm, ReminderList } from "@/components/reminder-manager";
import { getCurrentUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listReminders } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { getSettings, telegramConfigured } from "@/lib/settings";

export const metadata: Metadata = { title: "Alarms" };
export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  const [{ t }, user] = await Promise.all([getI18n(), getCurrentUser()]);
  if (!user) return null;

  const [reminders, appSettings] = await Promise.all([listReminders(user.id), getSettings()]);

  // eslint-disable-next-line react-hooks/purity -- "overdue" is computed from the real current time
  const now = Date.now();
  const overdue = reminders.open.filter(
    (r) => new Date(r.dueAt).getTime() < now && !r.notifiedAt,
  ).length;
  const notified = reminders.open.filter((r) => r.notifiedAt).length;
  const telegramReady = telegramConfigured(appSettings) && Boolean(user.telegramChatId);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.operations")}
        title={t("rem.title")}
        description={t("rem.description")}
      />

      <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t("rem.upcoming")} value={reminders.open.length} icon={<AlarmClock size={15} />} tone="accent" />
        <Stat label={t("rem.overdue")} value={overdue} icon={<AlarmClock size={15} />} tone={overdue ? "danger" : "ok"} />
        <Stat label={t("nt.title")} value={notified} icon={<Bell size={15} />} tone="warn" />
        <SpotlightPanel className="p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="label">Telegram</span>
            <Send size={15} className={telegramReady ? "text-emerald-300" : "text-faint"} />
          </div>
          <div
            className={`mt-3 font-mono text-[15px] font-semibold ${
              telegramReady ? "text-emerald-300" : "text-faint"
            }`}
          >
            {telegramReady ? "ready" : t("int.notConfigured")}
          </div>
          <div className="mt-2 text-[11px] leading-relaxed text-faint">{t("int.remindersDesc")}</div>
        </SpotlightPanel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <ReminderList open={reminders.open} />
          <ReminderDoneList done={reminders.done} />
        </div>
        <aside className="space-y-4">
          <ReminderForm canCreate={canWrite(user, "reminder:manage")} />
        </aside>
      </div>
    </div>
  );
}
