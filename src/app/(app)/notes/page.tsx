import type { Metadata } from "next";
import { FilterBar } from "@/components/filter-bar";
import { NoteCard, NoteComposer } from "@/components/note-manager";
import { SectionTabs } from "@/components/section-tabs";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listNotes } from "@/lib/knowledge/queries";
import { hasPermission } from "@/lib/rbac";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.notes") };
}

export default async function NotesPage({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string; whose?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("notes")]);
  const notes = await listNotes(user.id, { q: params.q, tag: params.tag, mine: params.whose === "mine" });
  const tags = [...new Set([...(params.tag ? [params.tag] : []), ...notes.flatMap((note) => note.tags)])].sort();
  const filtered = Boolean(params.q || params.tag || params.whose);

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.notes")} description={t("note.description")} />
      <SectionTabs section="notes" />
      {hasPermission(user.role, "note:write") ? <NoteComposer /> : null}
      <FilterBar
        placeholder={t("note.search")}
        filters={[
          { key: "whose", label: t("note.whose"), options: [{ value: "", label: t("note.everybody"), empty: true }, { value: "mine", label: t("note.mine") }] },
          ...(tags.length > 0 ? [{ key: "tag", label: t("note.tag"), options: [{ value: "", label: t("note.anyTag"), empty: true }, ...tags.map((tag) => ({ value: tag, label: tag }))] }] : []),
        ]}
      />
      {notes.length === 0 ? (
        <Panel>
          <EmptyState title={t(filtered ? "common.noResults" : "note.none")} description={t(filtered ? "common.noResultsHint" : "note.noneHint")} />
        </Panel>
      ) : (
        <div className="note-grid">
          {notes.map((note) => (
            <NoteCard key={note.id} note={note} mine={note.ownerId === user.id} />
          ))}
        </div>
      )}
    </div>
  );
}
