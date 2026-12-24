import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock, Pencil } from "lucide-react";
import { CodeCopy } from "@/components/code-copy";
import { ActionButton } from "@/components/form";
import { PrintButton } from "@/components/print-button";
import { Time } from "@/components/time";
import { PageHeader, Panel, PanelHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { canChange, canControl, canSee } from "@/lib/knowledge/access";
import { getRevision, getText, listRevisions } from "@/lib/knowledge/queries";
import { calloutLabels, outline, renderMarkdown } from "@/lib/markdown";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.documents") };
}

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const [{ t }, { id }, { v }, user] = await Promise.all([getI18n(), params, searchParams, requireSection("documents")]);
  const paper = await getText(Number(id), "documents");
  if (!paper || !canSee(paper, user)) notFound();
  const [revisions, old] = await Promise.all([listRevisions(paper.id), v && Number(v) !== paper.version ? getRevision(paper.id, Number(v)) : null]);
  const shown = old ?? paper;
  const parts = outline(shown.body);
  const top = Math.min(...parts.map((part) => part.level));

  return (
    <div className="space-y-4">
      <Link href="/documents" className="no-print inline-flex items-center gap-2 text-[14px] text-muted hover:text-ink">
        <ArrowLeft size={15} /> {t("nav.documents")}
      </Link>
      <PageHeader
        title={shown.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-3">
            {t(`doc.kind.${paper.kind}`)}
            {paper.folder ? <span>{paper.folder}</span> : null}
            {paper.visibility === "private" ? (
              <span className="inline-flex items-center gap-1.5">
                <Lock size={14} /> {t("vis.private")}
              </span>
            ) : null}
            <span>
              {paper.updatedByName ? `${paper.updatedByName}, ` : ""}
              <Time value={shown === paper ? paper.updatedAt : shown.createdAt} />
            </span>
          </span>
        }
        actions={
          <>
            <PrintButton />
            {canChange(paper, user, "document:write") ? (
              <Link href={`/documents/${paper.id}/edit`} className="btn btn-primary">
                <Pencil size={16} /> {t("common.edit")}
              </Link>
            ) : null}
          </>
        }
      />
      {old ? (
        <p className="notice" role="note">
          {t("doc.oldVersion", { version: old.version })}{" "}
          <Link href={`/documents/${paper.id}`} className="link">
            {t("doc.openCurrent")}
          </Link>
        </p>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_270px]">
        <Panel>
          <div className="md px-5 py-5 sm:px-8 sm:py-7" dangerouslySetInnerHTML={{ __html: renderMarkdown(shown.body, calloutLabels(t), { anchors: true }) || `<p>${t("md.empty")}</p>` }} />
          <CodeCopy />
        </Panel>
        <aside className="no-print space-y-4 lg:sticky lg:top-20">
          {parts.length > 1 ? (
            <Panel as="section">
              <PanelHeader title={t("doc.contents")} />
              <ul className="max-h-[46vh] space-y-0.5 overflow-y-auto p-2 text-[14px]">
                {parts.map((part) => (
                  <li key={part.id} style={{ paddingLeft: (part.level - top) * 14 }}>
                    <a href={`#${part.id}`} className="block rounded-tag px-2 py-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink">
                      {part.text}
                    </a>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          <Panel as="section">
            <PanelHeader title={t("doc.versions")} />
            <ul className="max-h-72 divide-y divide-line overflow-y-auto text-[13.5px]">
              {revisions.map((revision) => (
                <li key={revision.id}>
                  <Link href={revision.version === paper.version ? `/documents/${paper.id}` : `/documents/${paper.id}?v=${revision.version}`} aria-current={revision.version === shown.version ? "true" : undefined} className="flex items-baseline gap-3 px-4 py-2.5 hover:bg-surface-2 aria-[current]:bg-surface-2">
                    <span className="figure">{revision.version}</span>
                    <span className="min-w-0 flex-1 truncate">{revision.editorName}</span>
                    <Time value={revision.createdAt} style="relative" className="text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
          {canControl(paper, user) ? (
            <ActionButton url={`/api/documents/${paper.id}`} method="DELETE" confirm={t("common.deleteAsk")} toast={t("common.deleted")} goTo="/documents">
              {t("common.delete")}
            </ActionButton>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
