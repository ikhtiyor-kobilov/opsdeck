import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { RunbookEditor } from "@/components/runbook-editor";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { getRunbook, listRunbookCategories, listServiceOptions } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSection("runbooks");
  const data = await getRunbook((await params).slug);
  return { title: data?.runbook.title };
}

export default async function EditRunbookPage({ params }: Props) {
  const [{ t }, { slug }, user] = await Promise.all([getI18n(), params, requireSection("runbooks")]);
  const canPublish = canWrite(user, "runbook:publish");
  const [data, services, categories] = await Promise.all([getRunbook(slug), listServiceOptions(), listRunbookCategories()]);
  if (!data) notFound();
  if (!canWrite(user) || (data.runbook.status === "published" && !canPublish)) redirect(`/runbooks/${slug}`);
  return (
    <div className="space-y-4">
      <BackLink href={`/runbooks/${slug}`}>{data.runbook.title}</BackLink>
      <PageHeader title={t("rb.editTitle")} />
      <RunbookEditor runbook={data.runbook} services={services} categories={categories} canPublish={canPublish} />
    </div>
  );
}
