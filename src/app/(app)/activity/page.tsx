import type { Metadata } from "next";
import { Activity as ActivityIcon, GitCommit } from "lucide-react";
import { Chip, EmptyState, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { listActivity } from "@/lib/queries";
import { formatDateTime, relativeTime } from "@/lib/utils";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "Audit trail" };
export const dynamic = "force-dynamic";

const VERB_TONE: Record<string, string> = {
  declared: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
  resolved: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  published: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  created: "bg-cyan-500/15 text-cyan-300 ring-cyan-500/30",
  updated: "bg-violet-500/15 text-violet-300 ring-violet-500/30",
  ran: "bg-amber-400/15 text-amber-300 ring-amber-400/30",
  completed: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
};

export default async function ActivityPage() {
  const { t } = await getI18n();
  const entries = await listActivity(120);

  const grouped = entries.reduce<Record<string, typeof entries>>((acc, entry) => {
    const key = new Date(entry.createdAt).toDateString();
    acc[key] = acc[key] ?? [];
    acc[key].push(entry);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.operations")}
        title={t("act.title")}
        description={t("act.description")}
      />

      <Panel>
        <PanelHeader
          title={t("act.recent")}
          subtitle={`${entries.length} events retained in this view`}
          icon={<ActivityIcon size={15} />}
        />
        {entries.length === 0 ? (
          <EmptyState
            icon={<GitCommit size={20} />}
            title="Nothing logged yet"
            description="Actions will appear here as your team works incidents and runbooks."
          />
        ) : (
          <div>
            {Object.entries(grouped).map(([day, items]) => (
              <div key={day}>
                <p className="label sticky top-14 z-10 border-y border-line/70 bg-canvas-2/80 px-5 py-2 backdrop-blur">
                  {day}
                </p>
                <ul className="divide-y divide-line/60">
                  {items.map((entry) => (
                    <li key={entry.id} className="flex items-start gap-3 px-5 py-3.5">
                      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-faint ring-1 ring-line">
                        <ActivityIcon size={13} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] text-muted">
                          <span className="font-semibold text-ink">
                            {entry.actorName ?? "system"}
                          </span>{" "}
                          {entry.summary}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-faint">
                          <span>{formatDateTime(entry.createdAt)} UTC</span>
                          <span>·</span>
                          <span>{relativeTime(entry.createdAt)}</span>
                          <span>·</span>
                          <span>{entry.entity}</span>
                        </p>
                      </div>
                      <Chip className={VERB_TONE[entry.verb] ?? "bg-surface-2 text-muted ring-line"}>
                        {entry.verb}
                      </Chip>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
