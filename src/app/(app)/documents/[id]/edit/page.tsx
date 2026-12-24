import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DocumentForm } from "@/components/document-form";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { canChange, canControl, canSee } from "@/lib/knowledge/access";
import { getText, listFolders } from "@/lib/knowledge/queries";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("doc.edit") };
}

export default async function EditDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ t }, { id }, user] = await Promise.all([getI18n(), params, requireSection("documents")]);
  const paper = await getText(Number(id), "documents");
  if (!paper || !canSee(paper, user)) notFound();
  if (!canChange(paper, user, "document:write")) redirect(`/documents/${paper.id}`);
  return (
    <div className="space-y-4">
      <Link href={`/documents/${paper.id}`} className="inline-flex items-center gap-2 text-[14px] text-muted hover:text-ink">
        <ArrowLeft size={15} /> {paper.title}
      </Link>
      <PageHeader title={t("doc.edit")} />
      <DocumentForm key={paper.version} document={paper} folders={await listFolders(user.id)} canControl={canControl(paper, user)} />
    </div>
  );
}
