import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { DocumentForm } from "@/components/document-form";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listFolders } from "@/lib/knowledge/queries";
import { paperTemplates } from "@/lib/knowledge/templates";
import { hasPermission } from "@/lib/rbac";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("doc.new") };
}

export default async function NewDocumentPage() {
  const [{ t, locale }, user] = await Promise.all([getI18n(), requireSection("documents")]);
  if (!hasPermission(user.role, "document:write")) redirect("/documents");
  return (
    <div className="space-y-4">
      <BackLink href="/documents">{t("nav.documents")}</BackLink>
      <PageHeader title={t("doc.new")} description={t("doc.newHint")} />
      <DocumentForm document={null} folders={await listFolders(user.id)} templates={paperTemplates(locale)} />
    </div>
  );
}
