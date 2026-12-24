import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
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
      <Link href="/notes" className="inline-flex items-center gap-2 text-[14px] text-muted hover:text-ink">
        <ArrowLeft size={15} /> {t("nav.notes")}
      </Link>
      <NoteEditor key={note.id} note={note} canEdit={canChange(note, user, "note:write")} canControl={canControl(note, user)} />
    </div>
  );
}
