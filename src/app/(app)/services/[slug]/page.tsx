import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  MessageSquare,
  Timer,
  Users,
} from "lucide-react";
import { Avatar, Chip, Panel, PanelHeader, PageHeader } from "@/components/ui";
import { ServiceStatusControl } from "@/components/service-manager";
import { Elapsed } from "@/components/elapsed";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { getService } from "@/lib/queries";
import {
  INCIDENT_STATUS,
  RUNBOOK_STATUS,
  SEVERITY,
  SERVICE_STATUS,
  TIERS,
  cn,
  formatDateTime,
  relativeTime,
} from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getService(slug);
  return { title: data ? data.service.name : "Service not found" };
}

export const dynamic = "force-dynamic";

export default async function ServiceDetailPage({ params }: Props) {
  const { slug } = await params;
  const [user, data] = await Promise.all([getCurrentUser(), getService(slug)]);
  if (!data) notFound();

  const { service } = data;
  const links = [
    { label: "Repository", url: service.repoUrl },
    { label: "Dashboard", url: service.dashboardUrl },
    { label: "Logs", url: service.logsUrl },
  ].filter((l) => l.url);

  return (
    <div className="space-y-6">
      <Link href="/services" className="inline-flex items-center gap-2 text-xs text-faint transition hover:text-muted">
        <ArrowLeft size={13} /> Service catalogue
      </Link>

      <PageHeader
        eyebrow={TIERS[service.tier].label}
        title={service.name}
        description={service.description ?? undefined}
        actions={
          <div className="flex items-center gap-2">
            <Chip className={cn("bg-surface-2 ring-line", SERVICE_STATUS[service.status].className)}>
              <span className={cn("size-1.5 rounded-full", SERVICE_STATUS[service.status].dot)} />
              {SERVICE_STATUS[service.status].label}
            </Chip>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Panel>
            <PanelHeader
              title="Runbook coverage"
              subtitle={`${data.runbooks.filter((r) => r.status === "published").length} published of ${data.runbooks.length}`}
              icon={<BookOpen size={15} />}
            />
            {data.runbooks.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-faint">
                No runbooks linked to this service yet.
              </p>
            ) : (
              <ul className="divide-y divide-line/70">
                {data.runbooks.map((runbook) => (
                  <li key={runbook.id}>
                    <Link
                      href={`/runbooks/${runbook.slug}`}
                      className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-white/[0.03]"
                    >
                      <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink transition hover:text-accent">
                        {runbook.title}
                      </span>
                      <span className="font-mono text-[11px] text-faint">
                        ~{runbook.estimatedMinutes}m
                      </span>
                      <Chip className={RUNBOOK_STATUS[runbook.status].className}>
                        {RUNBOOK_STATUS[runbook.status].label}
                      </Chip>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel>
            <PanelHeader
              title="Incident history"
              subtitle="Most recent events affecting this service"
              icon={<MessageSquare size={15} />}
            />
            {data.incidents.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-faint">
                No incidents recorded. Keep it that way.
              </p>
            ) : (
              <ul className="divide-y divide-line/70">
                {data.incidents.map((incident) => (
                  <li key={incident.id}>
                    <Link
                      href={`/incidents/${incident.id}`}
                      className="flex flex-wrap items-center gap-3 px-5 py-3.5 transition hover:bg-white/[0.03]"
                    >
                      <Chip className={SEVERITY[incident.severity].className}>
                        {SEVERITY[incident.severity].label}
                      </Chip>
                      <span className="min-w-0 flex-1 truncate text-[13.5px]">{incident.title}</span>
                      <span className="font-mono text-[11.5px] text-accent tabular-nums">
                        <Elapsed since={incident.detectedAt} until={incident.resolvedAt} />
                      </span>
                      <span className="font-mono text-[10.5px] text-faint">
                        {INCIDENT_STATUS[incident.status].label}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <aside className="space-y-4">
          {canWrite(user) ? (
            <Panel className="p-5">
              <p className="label mb-3">Set health posture</p>
              <ServiceStatusControl serviceId={service.id} current={service.status} />
            </Panel>
          ) : null}

          <Panel className="p-5">
            <p className="label mb-4">Ownership</p>
            <dl className="space-y-3 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-faint">
                  <Users size={13} /> Team
                </dt>
                <dd className="text-muted">{service.ownerTeam ?? "unassigned"}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-faint">Paging channel</dt>
                <dd className="font-mono text-muted">{service.onCallChannel ?? "—"}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-faint">Registered</dt>
                <dd className="font-mono text-muted">{relativeTime(service.createdAt)}</dd>
              </div>
            </dl>

            {links.length > 0 ? (
              <div className="mt-4 space-y-2 border-t border-line/70 pt-4">
                {links.map((link) => (
                  <a
                    key={link.label}
                    href={link.url as string}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-canvas-2/60 px-3.5 py-2.5 text-[12.5px] text-muted transition hover:border-accent/40 hover:text-accent"
                  >
                    {link.label}
                    <ExternalLink size={12} />
                  </a>
                ))}
              </div>
            ) : null}
          </Panel>

          <Panel>
            <PanelHeader title="On-call coverage" icon={<Timer size={14} />} />
            {data.shifts.length === 0 ? (
              <p className="px-5 py-5 text-center text-[12px] text-faint">No shifts scheduled.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {data.shifts.map((shift) => (
                  <li key={shift.id} className="flex items-center gap-3 px-5 py-3">
                    <Avatar name={shift.userName} size={26} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px]">{shift.userName}</p>
                      <p className="font-mono text-[10.5px] text-faint">
                        {formatDateTime(shift.startsAt)} → {formatDateTime(shift.endsAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}
