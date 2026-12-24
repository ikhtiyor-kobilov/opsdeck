import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EditMember, NewMember, RoleMatrix } from "@/components/team-manager";
import { Time } from "@/components/time";
import { Avatar, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listTeam } from "@/lib/queries";
import { PERMISSION_CATALOGUE, ROLE_KEYS, canWrite, getMatrix } from "@/lib/rbac";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.team") };
}

export default async function TeamPage() {
  const [{ t }, user] = await Promise.all([getI18n(), requireUser()]);
  if (!canWrite(user, "team:manage")) redirect("/admin");
  const [team, matrix] = await Promise.all([listTeam(), getMatrix()]);
  const roles = ROLE_KEYS.map((key) => ({ key, label: t(`role.${key}`) }));

  return (
    <div className="space-y-4">
      <PageHeader title={t("nav.team")} description={t("team.description")} actions={<NewMember roles={roles} canMakeAdmin={user!.role === "admin"} />} />
      <Panel className="overflow-x-auto">
        <table data-fold className="table md:min-w-[820px]">
          <thead>
            <tr>
              <th>{t("common.name")}</th>
              <th className="extra">{t("team.role")}</th>
              <th className="extra">{t("team.team")}</th>
              <th className="extra">{t("team.protection")}</th>
              <th className="extra">{t("team.lastSeen")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {team.map((member) => (
              <tr key={member.id} className={cn(!member.active && "text-muted")}>
                <td>
                  <span className="flex items-center gap-3">
                    <Avatar name={member.name} accent={member.accent} size={34} className={cn(!member.active && "bg-surface-2 text-muted")} />
                    <span>
                      <span className="block text-[15px] font-medium">
                        {member.name}
                        {member.active ? null : <span className="ml-2 text-[13px] font-normal text-danger">{t("team.blocked")}</span>}
                      </span>
                      <span className="block text-[13px] text-muted">{member.email}</span>
                      <span className="block text-[13px] md:hidden">{t(`role.${member.role}`)}</span>
                    </span>
                  </span>
                </td>
                <td className="extra">{t(`role.${member.role}`)}</td>
                <td className="extra">{member.team}</td>
                <td className={cn("extra", !member.totpEnabled && "text-muted")}>{t(member.totpEnabled ? "team.twoFactor" : "team.passwordOnly")}</td>
                <td className="extra">{member.lastSeenAt ? <Time value={member.lastSeenAt} style="relative" /> : t("team.never")}</td>
                <td className="text-right">{member.role !== "admin" || user!.role === "admin" ? <EditMember member={member} roles={roles} isSelf={member.id === user!.id} canMakeAdmin={user!.role === "admin"} /> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel as="section" className="overflow-x-auto">
        <PanelHeader title={t("rbac.title")} subtitle={t("rbac.hint")} />
        <RoleMatrix roles={roles} permissions={PERMISSION_CATALOGUE.map(({ key, category }) => ({ key, category }))} granted={Object.fromEntries(ROLE_KEYS.map((role) => [role, [...(matrix.get(role) ?? [])]]))} editable={canWrite(user, "rbac:manage")} />
      </Panel>
    </div>
  );
}
