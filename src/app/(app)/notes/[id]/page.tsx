import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { NoteEditor } from "@/components/note-manager";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { canChange, canControl, canSee } from "@/lib/knowledge/access";
import { getText } from "@/lib/knowledge/queries";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.notes") };
}

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ t }, { id }, user] = await Promise.all([getI18n(), params, requireSection("notes")]);
  const note = await getText(Number(id), "notes");
  if (!note || !canSee(note, user)) notFound();
  return (
    <div className="mx-auto max-w-[900px] space-y-4">
      <BackLink href="/notes">{t("nav.notes")}</BackLink>
      <NoteEditor key={note.id} note={note} canEdit={canChange(note, user, "note:write")} canControl={canControl(note, user)} />
    </div>
  );
}
