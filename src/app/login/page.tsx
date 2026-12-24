import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { I18nProvider } from "@/components/i18n-provider";
import { LoginScreen } from "@/components/login-screen";
import { getCurrentUser } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";
import { getI18n } from "@/lib/i18n";
import { EFFECTS } from "@/lib/preferences";
import { getSettings } from "@/lib/settings";
import { EFFECTS_COOKIE } from "@/lib/theme";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("login.title") };
}

export default async function LoginPage() {
  await ensureBootstrap();
  if (await getCurrentUser()) redirect("/");
  const [{ locale }, settings, jar] = await Promise.all([getI18n(), getSettings(), cookies()]);
  const effects = EFFECTS.find((value) => value === jar.get(EFFECTS_COOKIE)?.value) ?? settings.effects;
  return (
    <I18nProvider locale={locale} signedIn={false}>
      <LoginScreen effects={effects} workspaceName={settings.workspaceName} />
    </I18nProvider>
  );
}
