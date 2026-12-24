import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { ApiTokens } from "@/components/api-tokens";
import { PasswordForm } from "@/components/password-form";
import { Appearance, MenuChoice, TelegramKinds } from "@/components/preference-forms";
import { ProfileForm, Sessions } from "@/components/profile-manager";
import { ProfileTelegram } from "@/components/profile-telegram";
import { ProfileTotp } from "@/components/profile-totp";
import { PageHeader, Panel, PanelHeader } from "@/components/ui";
import { db } from "@/db";
import { users } from "@/db/schema";
import { listSessions, requireUser } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { getI18n } from "@/lib/i18n";
import { listTokens } from "@/lib/ops/queries";
import { openSections } from "@/lib/sections";
import { getSettings } from "@/lib/settings";
import { isTheme, THEME_COOKIE } from "@/lib/theme";
import { timeZones } from "@/lib/time";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.settings") };
}

const TABS = ["profile", "appearance", "menu", "notifications", "security"] as const;

/** What a person decides for themselves. What applies to everybody is in the control panel. */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [{ t }, params, user, settings, jar] = await Promise.all([getI18n(), searchParams, requireUser(), getSettings(), cookies()]);
  const tab = TABS.find((value) => value === params.tab) ?? TABS[0];
  const open = openSections(settings.sections, user.role);
  const theme = jar.get(THEME_COOKIE)?.value;

  const account = async () => (await db.select({ totpEnabled: users.totpEnabled, telegramEnabled: users.telegramEnabled }).from(users).where(eq(users.id, user.id)).limit(1))[0];
  const content = {
    profile: () => (
      <Panel as="section">
        <PanelHeader title={t("pr.about")} />
        <ProfileForm name={user.name} team={user.team} timezone={user.timezone} accent={user.accent} zones={timeZones(user.timezone)} />
      </Panel>
    ),
    appearance: () => (
      <Panel as="section">
        <PanelHeader title={t("set.tab.appearance")} subtitle={t("set.appearanceHint")} />
        <Appearance preferences={user.preferences} theme={isTheme(theme) ? theme : "night"} workspaceEffects={settings.effects} open={open} />
      </Panel>
    ),
    menu: () => (
      <Panel as="section">
        <PanelHeader title={t("set.tab.menu")} subtitle={t("set.menuHint")} />
        <MenuChoice preferences={user.preferences} open={open} />
      </Panel>
    ),
    notifications: async () => (
      <>
        <Panel as="section">
          <PanelHeader title={t("pr.telegram")} subtitle={t("pr.telegramHint")} />
          <ProfileTelegram linked={Boolean(user.telegramChatId)} enabled={(await account())?.telegramEnabled ?? false} botConfigured={Boolean(settings.telegram.botToken)} />
        </Panel>
        <Panel as="section">
          <PanelHeader title={t("set.kinds")} subtitle={t("set.kindsHint")} />
          <TelegramKinds preferences={user.preferences} />
        </Panel>
      </>
    ),
    security: async () => {
      const [facts, tokens, sessions] = await Promise.all([account(), listTokens(user.id), listSessions(user.id)]);
      return (
        <>
          <Panel as="section">
            <PanelHeader title={t("pr.password")} subtitle={t("pr.passwordHint")} />
            <PasswordForm />
          </Panel>
          <Panel as="section">
            <PanelHeader title={t("pr.twoFactor")} subtitle={t(facts?.totpEnabled ? "pr.twoFactorOn" : "pr.twoFactorOff")} />
            <ProfileTotp enabled={facts?.totpEnabled ?? false} />
          </Panel>
          <Panel as="section">
            <PanelHeader title={t("pr.devices")} subtitle={t("pr.devicesHint")} />
            <Sessions sessions={sessions} />
          </Panel>
          <Panel as="section">
            <PanelHeader title={t("pr.tokens")} subtitle={t("pr.tokensHint")} />
            <ApiTokens tokens={tokens} baseUrl={baseUrl()} />
          </Panel>
        </>
      );
    },
  }[tab];

  return (
    <div className="max-w-[980px] space-y-4">
      <PageHeader title={t("nav.settings")} description={`${user.email}, ${t(`role.${user.role}`).toLowerCase()}`} />
      <nav aria-label={t("nav.settings")} className="tabs">
        {TABS.map((value) => (
          <Link key={value} href={`/settings?tab=${value}`} aria-current={value === tab ? "page" : undefined} className="tab">
            {t(`set.tab.${value}`)}
          </Link>
        ))}
      </nav>
      {await content()}
    </div>
  );
}
