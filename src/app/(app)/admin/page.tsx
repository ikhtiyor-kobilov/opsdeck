import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SectionIcon } from "@/components/section-icon";
import { Time } from "@/components/time";
import { PageHeader, Panel, PanelHeader, Readouts } from "@/components/ui";
import { adminTabsFor } from "@/lib/admin-tabs";
import { requireUser } from "@/lib/auth";
import { CONTENT_KINDS, countContent, getStorage } from "@/lib/content-admin";
import { getI18n } from "@/lib/i18n";
import { listActivity, listTeam } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { localizeRecord } from "@/lib/record-texts";
import { SECTION_KEYS } from "@/lib/sections";
import { getSettings } from "@/lib/settings";
import { telegramAudience } from "@/lib/telegram";
import { cn, formatBytes } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.admin") };
}

export default async function AdminPage() {
  const [{ t, locale }, user] = await Promise.all([getI18n(), requireUser()]);
  // Somebody who may only manage integrations lands on what they can open.
  if (!canWrite(user, "workspace:manage")) redirect(adminTabsFor(user)[0]?.href ?? "/");
  const [counts, storage, team, settings, audience, { rows: activity }] = await Promise.all([countContent(), getStorage(), listTeam(), getSettings(), telegramAudience(), listActivity({})]);
  const active = team.filter((member) => member.active);
  const open = SECTION_KEYS.filter((key) => settings.sections[key].length > 0);

  return (
    <div className="space-y-5">
      <PageHeader title={t("nav.admin")} description={t("adm.description")} />
      <Readouts
        items={[
          { label: t("adm.members"), value: active.length, hint: t("adm.membersHint", { count: active.filter((member) => member.totpEnabled).length }) },
          { label: t("adm.sections"), value: `${open.length}/${SECTION_KEYS.length}`, hint: t("adm.sectionsHint") },
          { label: t("adm.storage"), value: formatBytes(storage.database), hint: t("adm.storageHint", { size: formatBytes(storage.uploads) }) },
          { label: "Telegram", value: settings.telegram.botToken ? audience.length : "–", hint: t(settings.telegram.botToken ? "adm.telegramOn" : "adm.telegramOff"), tone: settings.telegram.botToken ? "default" : "warn" },
        ]}
      />
      <section className="space-y-2.5">
        <h2 className="text-[17px]">{t("adm.records")}</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {CONTENT_KINDS.map((kind) => {
            const off = settings.sections[kind].length === 0;
            return (
              <li key={kind}>
                <Link href={`/admin/content?kind=${kind}`} className="panel flex h-full flex-col gap-3 p-4 transition-colors hover:border-accent">
                  <span className="flex items-center justify-between gap-2 text-muted">
                    <SectionIcon section={kind} size={19} />
                    {off ? <span className="text-[12.5px]">{t("adm.off")}</span> : null}
                  </span>
                  <span className={cn("figure text-[24px] leading-none", off && "text-muted")}>{counts[kind]}</span>
                  <span className="text-[14px]">{t(`nav.${kind}`)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <Panel as="section">
        <PanelHeader
          title={t("adm.recent")}
          action={
            <Link href="/admin/activity" className="btn btn-ghost btn-sm">
              {t("common.viewAll")}
            </Link>
          }
        />
        <ul className="divide-y divide-line">
          {activity.slice(0, 8).map(({ entry }) => (
            <li key={entry.id} className="flex items-baseline gap-4 px-4 py-2.5 text-[14.5px]">
              <p className="min-w-0 flex-1 break-words">
                <span className="font-medium">{entry.actorName && entry.actorName !== "system" ? entry.actorName : t("common.system")}</span> {localizeRecord(entry.summary, locale, t)}
              </p>
              <Time value={entry.createdAt} style="relative" className="shrink-0 text-[13px] text-muted" />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
