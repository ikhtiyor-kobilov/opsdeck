import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { PasswordForm, ProfileForm, SessionsPanel } from "@/components/profile-manager";
import { ProfileTelegram } from "@/components/profile-telegram";
import { ProfileTotp } from "@/components/profile-totp";
import { getCurrentUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "Your profile" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const { t } = await getI18n();
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.account")}
        title={t("pr.title")}
        description={t("pr.description")}
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <ProfileForm
          name={user.name}
          team={user.team}
          timezone={user.timezone}
          accent={user.accent}
          email={user.email}
          role={user.role}
        />
        <PasswordForm />
      </div>
      <ProfileTotp />
      <ProfileTelegram />
      <SessionsPanel />
    </div>
  );
}
