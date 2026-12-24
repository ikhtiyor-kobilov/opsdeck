import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { RunbookEditor } from "@/components/runbook-editor";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { TRACKS } from "@/lib/ops/options";
import { listTemplates, templateDraft } from "@/lib/ops/runbook-templates";
import { listRunbookCategories, listServiceOptions } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("rb.new") };
}

export default async function NewRunbookPage({ searchParams }: { searchParams: Promise<{ template?: string; track?: string }> }) {
  const [{ t, locale }, user, params] = await Promise.all([getI18n(), requireSection("runbooks"), searchParams]);
  if (!canWrite(user)) redirect("/runbooks");
  const [services, categories] = await Promise.all([listServiceOptions(), listRunbookCategories()]);
  const track = TRACKS.find((value) => value === params.track) ?? null;
  const templates = [...listTemplates(locale), { id: "blank", track: null, title: t("rb.templateBlank"), summary: "" }].map(({ id, track: owner, title, summary }) => ({ id, track: owner, title, summary, draft: templateDraft(id, locale)! }));
  return (
    <div className="space-y-4">
      <BackLink href="/runbooks">{t("nav.runbooks")}</BackLink>
      <PageHeader title={t("rb.new")} description={t("rb.writeDesc")} />
      <RunbookEditor runbook={null} initial={templateDraft(params.template, locale)} track={track} templates={templates} services={services} categories={categories} canPublish={canWrite(user, "runbook:publish")} />
    </div>
  );
}
