import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RunbookEditor } from "@/components/runbook-editor";
import { PageHeader } from "@/components/ui";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { listServiceOptions } from "@/lib/queries";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "New runbook" };
export const dynamic = "force-dynamic";

export default async function NewRunbookPage() {
  const { t } = await getI18n();
  const user = await getCurrentUser();
  if (!canWrite(user)) redirect("/runbooks");
  const services = await listServiceOptions();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.knowledge")}
        title={t("rb.writeTitle")}
        description={t("rb.writeDesc")}
      />
      <RunbookEditor
        canPublish={user?.role === "admin" || user?.role === "editor"}
        services={services}
        draft={{
          title: "",
          summary: "",
          body: "",
          category: "Operations",
          tags: [],
          status: "draft",
          serviceId: null,
          estimatedMinutes: 10,
        }}
      />
    </div>
  );
}
