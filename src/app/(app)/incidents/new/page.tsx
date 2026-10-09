import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { IncidentForm } from "@/components/incident-form";
import { PageHeader } from "@/components/ui";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { listRunbookOptions, listServiceOptions, listTeam } from "@/lib/queries";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "Declare incident" };
export const dynamic = "force-dynamic";

export default async function NewIncidentPage() {
  const { t } = await getI18n();
  const user = await getCurrentUser();
  if (!canWrite(user)) redirect("/incidents");
  if (!user) redirect("/login");

  const [services, runbooks, team] = await Promise.all([
    listServiceOptions(),
    listRunbookOptions(),
    listTeam(),
  ]);

  const commanders = team
    .filter((member) => member.active && member.role !== "viewer")
    .map((member) => ({ id: member.id, name: member.name }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.command")}
        title={t("inc.declareTitle")}
        description={t("inc.declareDesc")}
      />
      <IncidentForm
        services={services.map((s) => ({ id: s.id, name: s.name }))}
        runbooks={runbooks}
        commanders={commanders.length ? commanders : [{ id: user.id, name: user.name }]}
        currentUserId={user.id}
      />
    </div>
  );
}
