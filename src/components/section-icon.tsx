import { AlarmClock, BookOpen, FileText, FolderOpen, KanbanSquare, NotebookPen, Table2, type LucideIcon } from "lucide-react";
import type { SectionKey } from "@/lib/sections";

const ICONS: Record<SectionKey, LucideIcon> = {
  tasks: KanbanSquare,
  notes: NotebookPen,
  reminders: AlarmClock,
  runbooks: BookOpen,
  documents: FileText,
  sheets: Table2,
  files: FolderOpen,
};

export function SectionIcon({ section, size = 17, className }: { section: SectionKey; size?: number; className?: string }) {
  const Icon = ICONS[section];
  return <Icon size={size} className={className} aria-hidden />;
}
