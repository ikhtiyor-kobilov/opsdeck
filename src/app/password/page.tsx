import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ForcedPassword } from "@/components/forced-password";
import { I18nProvider } from "@/components/i18n-provider";
import { getCurrentUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("pw.change") };
}

/** Where an account with a temporary password lands, and cannot leave until it is changed. */
export default async function PasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.mustChangePassword) redirect("/");
  const { locale } = await getI18n();
  return (
    <I18nProvider locale={locale} signedIn={false}>
      <ForcedPassword name={user.name} />
    </I18nProvider>
  );
}
