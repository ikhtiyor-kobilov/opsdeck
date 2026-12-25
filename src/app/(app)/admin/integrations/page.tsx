import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { AlertSources } from "@/components/alert-sources";
import { EscalationPolicies } from "@/components/escalation-policies";
import { TelegramSetup } from "@/components/telegram-setup";
import { WebhookManager } from "@/components/webhook-manager";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { webhooks } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { getI18n } from "@/lib/i18n";
import { FALLBACK_STEPS } from "@/lib/ops/escalation";
import { listAlertSources, listMemberOptions, listPolicies } from "@/lib/ops/queries";
import { loadScheduleOptions } from "@/lib/ops/oncall-store";
import { listServiceOptions } from "@/lib/queries";
import { ROLE_KEYS, canWrite } from "@/lib/rbac";
import { WEBHOOK_EVENTS } from "@/lib/webhooks";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.integrations") };
}

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireUser()]);
  const canAlerts = canWrite(user, "alert:configure");
  const canIntegrations = canWrite(user, "integrations:manage");
  const tabs = [...(canIntegrations ? ["telegram"] : []), ...(canAlerts ? ["sources", "escalation"] : []), ...(canIntegrations ? ["webhooks"] : [])];
  if (tabs.length === 0) redirect("/admin");
  const tab = tabs.find((value) => value === params.tab) ?? tabs[0]!;

  let content = null;
  if (tab === "sources") {
    const [sources, services] = await Promise.all([listAlertSources(), listServiceOptions()]);
    content = <AlertSources sources={sources} services={services} endpoint={`${baseUrl()}/api/ingest`} />;
  } else if (tab === "escalation") {
    const [policies, services, members, schedules] = await Promise.all([listPolicies(), listServiceOptions(), listMemberOptions(), loadScheduleOptions()]);
    content = <EscalationPolicies policies={policies} services={services} members={members} schedules={schedules} roles={ROLE_KEYS.map((key) => ({ key, label: t(`role.${key}`) }))} fallback={FALLBACK_STEPS} />;
  } else if (tab === "webhooks") {
    const hooks = await db.select().from(webhooks).orderBy(desc(webhooks.createdAt));
    content = <WebhookManager hooks={hooks.map(({ secret: _secret, ...hook }) => hook)} events={[...WEBHOOK_EVENTS]} />;
  } else {
    content = <TelegramSetup publicUrl={baseUrl()} />;
  }

  return (
    <div className="max-w-[1080px] space-y-4">
      <PageHeader title={t("nav.integrations")} />
      <nav aria-label={t("nav.integrations")} className="tabs">
        {tabs.map((value) => (
          <Link key={value} href={`/admin/integrations?tab=${value}`} aria-current={value === tab ? "page" : undefined} className="tab">
            {t(`int.tab.${value}`)}
          </Link>
        ))}
      </nav>
      {content}
    </div>
  );
}
