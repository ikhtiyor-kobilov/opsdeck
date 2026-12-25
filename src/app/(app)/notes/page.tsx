import type { Metadata } from "next";
import { FilterBar } from "@/components/filter-bar";
import { NoteCard, NoteComposer } from "@/components/note-manager";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader, Panel } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listNotes, listNoteTags } from "@/lib/knowledge/queries";
import { pageOf } from "@/lib/paging";
import { hasPermission } from "@/lib/rbac";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.notes") };
}

export default async function NotesPage({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string; whose?: string; page?: string }> }) {
  const [{ t }, params, user] = await Promise.all([getI18n(), searchParams, requireSection("notes")]);
  const [list, known] = await Promise.all([listNotes(user.id, { q: params.q, tag: params.tag, mine: params.whose === "mine" }, { page: pageOf(params.page) }), listNoteTags(user.id)]);
  const notes = list.rows;
  const tags = params.tag && !known.includes(params.tag) ? [params.tag, ...known] : known;
  const filtered = Boolean(params.q || params.tag || params.whose);

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.notes")} description={t("note.description")} />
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
      <Pager path="/notes" params={params} list={list} t={t} />
    </div>
  );
}
