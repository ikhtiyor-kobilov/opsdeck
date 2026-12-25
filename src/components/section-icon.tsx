import { AlarmClock, BookOpen, Boxes, CircleAlert, DatabaseBackup, FileBarChart, FileText, FolderOpen, Gauge, KanbanSquare, NotebookPen, PhoneCall, Radar, Rocket, Server, Siren, Table2, Wrench, type LucideIcon } from "lucide-react";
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
  oncall: PhoneCall,
  monitors: Radar,
  slos: Gauge,
  deployments: Rocket,
  assets: Server,
  backups: DatabaseBackup,
};

export function SectionIcon({ section, size = 17, className }: { section: SectionKey; size?: number; className?: string }) {
  const Icon = ICONS[section];
  return <Icon size={size} className={className} aria-hidden />;
}
