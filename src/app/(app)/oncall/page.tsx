import type { Metadata } from "next";
import { AlertTriangle, Clock, Timer, Users } from "lucide-react";
import { Avatar, Chip, EmptyState, PageHeader, Panel, PanelHeader, Stat } from "@/components/ui";
import { ShiftForm } from "@/components/oncall-manager";
import { DeleteButton } from "@/components/delete-button";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { listOncall, listServiceOptions, listTeam } from "@/lib/queries";
import { durationBetween, formatDateTime, relativeTime } from "@/lib/utils";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "On-call" };
export const dynamic = "force-dynamic";

export default async function OncallPage() {
  const { t } = await getI18n();
  const [user, { current, upcoming }, team, services] = await Promise.all([
    getCurrentUser(),
    listOncall(),
    listTeam(),
    listServiceOptions(),
  ]);

  const members = team.filter((m) => m.active).map((m) => ({ id: m.id, name: m.name }));
  const grouped = upcoming.reduce<Record<string, typeof upcoming>>((acc, shift) => {
    const key = new Date(shift.startsAt).toISOString().slice(0, 10);
    acc[key] = acc[key] ?? [];
    acc[key].push(shift);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.operations")}
        title={t("oc.title")}
        description={t("oc.description")}
        actions={
          canWrite(user) ? (
            <ShiftForm
              members={members}
              services={services.map((s) => ({ id: s.id, name: s.name }))}
            />
          ) : null
        }
      />

      <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="On-call now" value={current.length} tone="accent" icon={<Timer size={15} />} />
        <Stat label="Upcoming shifts" value={upcoming.length} icon={<Clock size={15} />} />
        <Stat label="Active responders" value={members.length} icon={<Users size={15} />} />
        <Stat
          label="Coverage gaps"
          value={current.length === 0 ? 1 : 0}
          tone={current.length === 0 ? "danger" : "ok"}
          icon={<AlertTriangle size={15} />}
          hint={current.length === 0 ? "Nobody is on-call right now" : "Primary rotation staffed"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <Panel>
          <PanelHeader
            title="Live coverage"
            subtitle="Shifts active at this moment"
            icon={<Timer size={15} />}
          />
          {current.length === 0 ? (
            <EmptyState
              icon={<AlertTriangle size={20} />}
              title="No active on-call"
              description="Schedule a shift so pages always reach a human."
            />
          ) : (
            <ul className="divide-y divide-line/70">
              {current.map((shift) => (
                <li key={shift.id} className="flex items-center gap-4 px-5 py-4">
                  <Avatar name={shift.userName} accent={shift.userAccent} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold">{shift.userName}</p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-faint">
                      {shift.rotation}
                      {shift.serviceName ? ` · ${shift.serviceName}` : " · all services"}
                      {shift.userTeam ? ` · ${shift.userTeam}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-[13px] text-accent">
                      {durationBetween(new Date(), shift.endsAt)} left
                    </p>
                    <p className="font-mono text-[10.5px] text-faint">
                      ends {formatDateTime(shift.endsAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Next up" subtitle="Upcoming rotation windows" icon={<Clock size={15} />} />
          <div className="max-h-[420px] overflow-y-auto">
            {upcoming.length === 0 ? (
              <EmptyState
                icon={<Clock size={20} />}
                title="Nothing scheduled"
                description="Plan at least two weeks of coverage ahead."
              />
            ) : (
              Object.entries(grouped).map(([day, shifts]) => (
                <div key={day}>
                  <p className="label border-y border-line/70 bg-canvas-2/50 px-5 py-2">
                    {new Date(day).toDateString().slice(0, 10)}
                  </p>
                  <ul className="divide-y divide-line/60">
                    {shifts.map((shift) => (
                      <li key={shift.id} className="flex items-center gap-3 px-5 py-3">
                        <Avatar name={shift.userName} accent={shift.userAccent} size={28} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px]">{shift.userName}</p>
                          <p className="font-mono text-[10.5px] text-faint">
                            {new Date(shift.startsAt).toISOString().slice(11, 16)} →{" "}
                            {new Date(shift.endsAt).toISOString().slice(11, 16)} · {shift.rotation}
                            {shift.serviceName ? ` · ${shift.serviceName}` : ""}
                          </p>
                        </div>
                        <Chip className="bg-surface-2 text-faint ring-line">
                          {relativeTime(shift.startsAt)}
                        </Chip>
                        {canWrite(user) ? (
                          <DeleteButton
                            url={`/api/oncall/${shift.id}`}
                            confirmText="Remove shift"
                            iconOnly
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
