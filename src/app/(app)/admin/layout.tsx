import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { TabNav } from "@/components/admin-nav";
import { adminTabsFor } from "@/lib/admin-tabs";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const [user, { t }] = await Promise.all([requireUser(), getI18n()]);
  const tabs = adminTabsFor(user);
  if (tabs.length === 0) redirect("/");
  return (
    <div className="space-y-5">
      <TabNav label={t("nav.admin")} tabs={tabs.map((tab) => ({ href: tab.href, label: t(`adm.tab.${tab.key}`) }))} />
      {children}
    </div>
  );
}
