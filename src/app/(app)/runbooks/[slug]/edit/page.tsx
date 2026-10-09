import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RunbookEditor } from "@/components/runbook-editor";
import { PageHeader } from "@/components/ui";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { getRunbook, listServiceOptions } from "@/lib/queries";
import { getI18n } from "@/lib/i18n";

type Props = { params: Promise<{ slug: string }> };

export const metadata: Metadata = { title: "Edit runbook" };
export const dynamic = "force-dynamic";

export default async function EditRunbookPage({ params }: Props) {
  const { t } = await getI18n();
  const { slug } = await params;
  const [user, data, services] = await Promise.all([
    getCurrentUser(),
    getRunbook(slug),
    listServiceOptions(),
  ]);
  if (!canWrite(user)) redirect("/runbooks");
  if (!data) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${data.runbook.category} · v${data.runbook.version}`}
        title={`Edit: ${data.runbook.title}`}
        description={t("rb.description")}
      />
      <RunbookEditor
        canPublish
        services={services}
        draft={{
          id: data.runbook.id,
          slug: data.runbook.slug,
          title: data.runbook.title,
          summary: data.runbook.summary ?? "",
          body: data.runbook.body,
          category: data.runbook.category,
          tags: data.runbook.tags,
          status: data.runbook.status,
          serviceId: data.runbook.serviceId,
          estimatedMinutes: data.runbook.estimatedMinutes,
        }}
      />
    </div>
  );
}
