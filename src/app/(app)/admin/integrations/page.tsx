import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { TelegramSetup } from "@/components/telegram-setup";
import { WebhookManager } from "@/components/webhook-manager";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { webhooks } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { getI18n } from "@/lib/i18n";
import { canWrite } from "@/lib/rbac";
import { WEBHOOK_EVENTS } from "@/lib/webhooks";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.integrations") };
}

const TABS = ["telegram", "webhooks"] as const;

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireUser()]);
  if (!canWrite(user, "integrations:manage")) redirect("/admin");
  const tab = TABS.find((value) => value === params.tab) ?? TABS[0];

  let content = null;
  if (tab === "webhooks") {
    const hooks = await db.select().from(webhooks).orderBy(desc(webhooks.createdAt));
    content = <WebhookManager hooks={hooks.map(({ secret: _secret, ...hook }) => hook)} events={[...WEBHOOK_EVENTS]} />;
  } else {
    content = <TelegramSetup publicUrl={baseUrl()} />;
  }

  return (
    <div className="max-w-[1080px] space-y-4">
      <PageHeader title={t("nav.integrations")} />
      <nav aria-label={t("nav.integrations")} className="tabs">
        {TABS.map((value) => (
          <Link key={value} href={`/admin/integrations?tab=${value}`} aria-current={value === tab ? "page" : undefined} className="tab">
            {t(`int.tab.${value}`)}
          </Link>
        ))}
      </nav>
      {content}
    </div>
  );
}
