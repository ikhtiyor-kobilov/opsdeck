import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { WorkspaceSettings } from "@/components/workspace-settings";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { canWrite } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("adm.tab.workspace") };
}

export default async function WorkspacePage() {
  const [{ t }, user, settings] = await Promise.all([getI18n(), requireUser(), getSettings(true)]);
  if (!canWrite(user, "workspace:manage")) redirect("/admin");
  return (
    <div className="max-w-[980px] space-y-4">
      <PageHeader title={t("adm.tab.workspace")} description={t("gen.description")} />
      <WorkspaceSettings workspaceName={settings.workspaceName} effects={settings.effects} slaSev1Minutes={settings.slaSev1Minutes} statusPagePublic={settings.statusPagePublic} statusPageLocked={process.env.STATUS_PAGE_PUBLIC === "false"} />
    </div>
  );
}
