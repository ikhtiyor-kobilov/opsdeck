import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Webhook } from "lucide-react";
import { PageHeader, Panel } from "@/components/ui";
import { WebhookManager } from "@/components/webhook-manager";
import { TelegramSetup } from "@/components/telegram-setup";
import { db } from "@/db";
import { webhooks } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "Integrations" };
export const dynamic = "force-dynamic";

export default async function IntegrationsPage() {
  const { t } = await getI18n();
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/profile");

  const hooks = await db.select().from(webhooks).orderBy(desc(webhooks.createdAt));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.administration")}
        title={t("int.title")}
        description={t("int.description")}
      />

      <TelegramSetup />

      <WebhookManager
        hooks={hooks.map((hook) => ({
          id: hook.id,
          name: hook.name,
          url: hook.url,
          events: hook.events,
          active: hook.active,
          lastStatus: hook.lastStatus,
          lastError: hook.lastError,
          lastDeliveryAt: hook.lastDeliveryAt,
        }))}
      />

      <Panel className="p-5">
        <div className="flex items-start gap-3">
          <Webhook size={16} className="mt-0.5 text-accent" />
          <div className="text-[12.5px] leading-relaxed text-muted">
            <p className="font-semibold text-ink">Verifying a delivery</p>
            <p className="mt-2">
              Receivers should re-compute the signature over the raw request body:
            </p>
            <pre className="mt-2 overflow-x-auto rounded-xl border border-line bg-canvas-2 p-3 font-mono text-[11.5px] text-cyan-200">{`expected = "sha256=" + hmac_sha256(secret, raw_body)
if expected != request.headers["x-opsdeck-signature"]: reject`}</pre>
            <p className="mt-2">
              Useful headers: <code className="font-mono text-accent">x-opsdeck-event</code>,{" "}
              <code className="font-mono text-accent">x-opsdeck-delivery</code> (unique id for
              idempotency). Failures never block the incident flow — they are recorded here and in
              the audit trail.
            </p>
          </div>
        </div>
      </Panel>
    </div>
  );
}
