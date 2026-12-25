import type { Translator } from "@/lib/i18n";
import type { AssetIssue } from "@/lib/ops/assets";
import { cn } from "@/lib/utils";

const SERIOUS = new Set<AssetIssue>(["support_over", "no_backup"]);

export function AssetIssues({ issues, t }: { issues: AssetIssue[]; t: Translator }) {
  if (issues.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {issues.map((issue) => (
        <span key={issue} className={cn("chip ring-1", SERIOUS.has(issue) ? "bg-fire/15 text-danger ring-fire/50" : "bg-solar/15 text-warn ring-solar/45")}>
          {t(`as.issue.${issue}`)}
        </span>
      ))}
    </span>
  );
}
