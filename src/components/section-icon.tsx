import { AlarmClock, BookOpen, Boxes, CircleAlert, FileBarChart, FileText, FolderOpen, KanbanSquare, NotebookPen, Siren, Table2, Wrench, type LucideIcon } from "lucide-react";
import type { SectionKey } from "@/lib/sections";

const ICONS: Record<SectionKey, LucideIcon> = {
  tasks: KanbanSquare,
  notes: NotebookPen,
  reminders: AlarmClock,
  runbooks: BookOpen,
  documents: FileText,
  sheets: Table2,
  files: FolderOpen,
  services: Boxes,
  incidents: CircleAlert,
  alerts: Siren,
  changes: Wrench,
  reports: FileBarChart,
};

export function SectionIcon({ section, size = 17, className }: { section: SectionKey; size?: number; className?: string }) {
  const Icon = ICONS[section];
  return <Icon size={size} className={className} aria-hidden />;
}
