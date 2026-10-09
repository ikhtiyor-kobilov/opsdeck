import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, MessageSquare, Plus, User } from "lucide-react";
import { Chip, EmptyState, PageHeader, Panel } from "@/components/ui";
import { FilterBar } from "@/components/filter-bar";
import { Elapsed } from "@/components/elapsed";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { listIncidents } from "@/lib/queries";
import { INCIDENT_STATUS, SEVERITY, formatDateTime, relativeTime } from "@/lib/utils";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "Incidents" };
export const dynamic = "force-dynamic";

export default async function IncidentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; severity?: string; q?: string }>;
}) {
  const { t } = await getI18n();
  const params = await searchParams;
  const [user, incidents] = await Promise.all([getCurrentUser(), listIncidents(params)]);

  const open = incidents.filter((i) => i.status !== "resolved");
  const resolved = incidents.filter((i) => i.status === "resolved");

  const Row = ({ incident }: { incident: (typeof incidents)[number] }) => (
    <li className="animate-fade-up">
      <Link
        href={`/incidents/${incident.id}`}
        className="group flex flex-wrap items-center gap-4 px-5 py-4 transition hover:bg-white/[0.03]"
      >
        <Chip className={SEVERITY[incident.severity].className}>
          {SEVERITY[incident.severity].label}
        </Chip>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium text-ink transition group-hover:text-accent">
            {incident.title}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-faint">
            <span>{incident.ref}</span>
            <span>·</span>
            <span>{incident.serviceName ?? "unassigned"}</span>
            <span>·</span>
            <span className="flex items-center gap-1">
              <User size={11} /> {incident.commanderName ?? "none"}
            </span>
            <span>·</span>
            <span className="flex items-center gap-1">
              <MessageSquare size={11} /> {Number(incident.updates)} updates
            </span>
          </p>
        </div>
        <div className="flex items-center gap-5 text-right">
          <div>
            <p className="font-mono text-[13px] text-accent tabular-nums">
              <Elapsed since={incident.detectedAt} until={incident.resolvedAt} />
            </p>
            <p className="label mt-0.5 flex items-center justify-end gap-1.5">
              <span
                className={`size-1.5 rounded-full ${INCIDENT_STATUS[incident.status].dot}`}
              />
              {INCIDENT_STATUS[incident.status].label}
            </p>
          </div>
          <div className="hidden w-28 text-right sm:block">
            <p className="text-[11.5px] text-muted">{relativeTime(incident.detectedAt)}</p>
            <p className="font-mono text-[10px] text-faint">
              {formatDateTime(incident.detectedAt)}
            </p>
          </div>
        </div>
      </Link>
    </li>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.command")}
        title={t("inc.title")}
        description={t("inc.description")}
        actions={
          canWrite(user) ? (
            <Link href="/incidents/new" className="btn btn-primary">
              <Plus size={15} /> Declare incident
            </Link>
          ) : null
        }
      />

      <Panel className="p-4">
        <FilterBar
          placeholder="Search by title or reference (INC-1042)…"
          filters={[
            {
              key: "status",
              label: "Status",
              options: [
                { value: "all", label: "All statuses" },
                { value: "open", label: "Open only" },
                { value: "investigating", label: "Investigating" },
                { value: "identified", label: "Identified" },
                { value: "monitoring", label: "Monitoring" },
                { value: "resolved", label: "Resolved" },
              ],
            },
            {
              key: "severity",
              label: "Severity",
              options: [
                { value: "all", label: "All severities" },
                { value: "sev1", label: "SEV1 critical" },
                { value: "sev2", label: "SEV2 high" },
                { value: "sev3", label: "SEV3 moderate" },
                { value: "sev4", label: "SEV4 low" },
              ],
            },
          ]}
        />
      </Panel>

      {incidents.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<CircleAlert size={20} />}
            title={t("common.noResults")}
            description="Nothing matches these filters — which might be excellent news."
          />
        </Panel>
      ) : (
        <div className="space-y-6">
          {open.length > 0 ? (
            <Panel>
              <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                <h2 className="text-[14px] font-semibold">Active ({open.length})</h2>
                <span className="label">live timers</span>
              </div>
              <ul className="divide-y divide-line/70">
                {open.map((incident) => (
                  <Row key={incident.id} incident={incident} />
                ))}
              </ul>
            </Panel>
          ) : null}

          {resolved.length > 0 ? (
            <Panel>
              <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                <h2 className="text-[14px] font-semibold">Closed ({resolved.length})</h2>
                <span className="label">last 30 retained</span>
              </div>
              <ul className="divide-y divide-line/70">
                {resolved.map((incident) => (
                  <Row key={incident.id} incident={incident} />
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      )}
    </div>
  );
}
