import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SectionMatrix } from "@/components/section-matrix";
import { PageHeader, Panel } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { canWrite } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("adm.tab.sections") };
}

export default async function SectionsPage() {
  const [{ t }, user, settings] = await Promise.all([getI18n(), requireUser(), getSettings(true)]);
  if (!canWrite(user, "workspace:manage")) redirect("/admin");
  return (
    <div className="space-y-4">
      <PageHeader title={t("adm.tab.sections")} description={t("adm.sections.description")} />
      <Panel className="overflow-hidden">
        <SectionMatrix access={settings.sections} />
      </Panel>
    </div>
  );
}
