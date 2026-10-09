import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KeyRound, ShieldCheck, Users } from "lucide-react";
import { Avatar, Chip, PageHeader, Panel, PanelHeader, Stat } from "@/components/ui";
import { InviteForm, RoleControls } from "@/components/team-manager";
import { DeleteButton } from "@/components/delete-button";
import { getCurrentUser } from "@/lib/auth";
import { listTeam } from "@/lib/queries";
import { ROLE_LABEL, formatDateTime, relativeTime } from "@/lib/utils";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "Team & access" };
export const dynamic = "force-dynamic";

const ROLE_HINT: Record<string, string> = {
  admin: "Manage members, delete records, full incident command",
  editor: "Author runbooks, declare and command incidents",
  viewer: "Read-only access to the console",
};

export default async function TeamPage() {
  const { t } = await getI18n();
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/");

  const team = await listTeam();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.administration")}
        title={t("team.title")}
        description={t("team.description")}
        actions={<InviteForm />}
      />

      <div className="stagger grid gap-4 sm:grid-cols-3">
        <Stat label="Members" value={team.length} icon={<Users size={15} />} />
        <Stat
          label="Responders"
          value={team.filter((m) => m.role !== "viewer").length}
          tone="accent"
          icon={<ShieldCheck size={15} />}
        />
        <Stat
          label="Deactivated"
          value={team.filter((m) => !m.active).length}
          tone="warn"
          icon={<KeyRound size={15} />}
        />
      </div>

      <Panel>
        <PanelHeader
          title={t("team.members")}
          subtitle={t("team.membersSub")}
          icon={<Users size={15} />}
        />
        <ul className="divide-y divide-line/70">
          {team.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <Avatar name={member.name} accent={member.accent} size={38} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate text-[14px] font-semibold">
                  {member.name}
                  {member.id === user.id ? (
                    <span className="label text-accent">you</span>
                  ) : null}
                </p>
                <p className="truncate font-mono text-[11.5px] text-faint">{member.email}</p>
                <p className="mt-1 font-mono text-[10.5px] text-faint">
                  {member.team ?? "no team"} · last seen {relativeTime(member.lastSeenAt)} · joined{" "}
                  {formatDateTime(member.createdAt)}
                </p>
                <p className="mt-1 text-[11px] text-faint">{ROLE_HINT[member.role]}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Chip
                  className={
                    member.role === "admin"
                      ? "bg-violet-500/15 text-violet-300 ring-violet-500/30"
                      : member.role === "editor"
                        ? "bg-cyan-500/15 text-cyan-300 ring-cyan-500/30"
                        : "bg-surface-2 text-faint ring-line"
                  }
                >
                  {ROLE_LABEL[member.role]}
                </Chip>
                <RoleControls
                  userId={member.id}
                  role={member.role}
                  active={member.active}
                  totpEnabled={member.totpEnabled}
                />
                {member.id !== user.id ? (
                  <DeleteButton
                    url={`/api/team/${member.id}`}
                    confirmText={`Remove ${member.name}`}
                    iconOnly
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel className="p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck size={16} className="mt-0.5 text-ok" />
          <div className="text-[12.5px] leading-relaxed text-muted">
            <p className="font-semibold text-ink">Security notes</p>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>Passwords are stored as scrypt hashes with per-user salts — never in plaintext.</li>
              <li>Sessions are opaque tokens hashed at rest in Postgres and expire after 14 days.</li>
              <li>Login attempts are rate limited per IP address.</li>
              <li>All state stays inside your Docker network; no outbound telemetry.</li>
            </ul>
          </div>
        </div>
      </Panel>
    </div>
  );
}
