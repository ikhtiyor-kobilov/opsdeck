import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { IncidentForm } from "@/components/incident-form";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { listMemberOptions } from "@/lib/ops/queries";
import { listRunbookOptions, listServiceOptions } from "@/lib/queries";
import { canWrite, hasPermission } from "@/lib/rbac";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("inc.declareTitle") };
}

export default async function NewIncidentPage({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const [{ t }, user, { service }] = await Promise.all([getI18n(), requireSection("incidents"), searchParams]);
  if (!user || !canWrite(user, "incident:command")) redirect("/incidents");
  const [services, runbooks, members] = await Promise.all([listServiceOptions(), listRunbookOptions(), listMemberOptions()]);

  return (
    <div className="max-w-[980px] space-y-4">
      <PageHeader title={t("inc.declareTitle")} description={t("inc.declareDesc")} />
      <IncidentForm
        services={services}
        runbooks={runbooks}
        commanders={members.filter((member) => hasPermission(member.role, "incident:command"))}
        currentUserId={user.id}
        serviceId={services.find((row) => row.slug === service)?.id ?? null}
      />
    </div>
  );
}
