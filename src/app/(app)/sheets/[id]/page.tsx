import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { SheetGrid } from "@/components/sheet-grid";
import { PageHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { canChange, canControl, canSee } from "@/lib/knowledge/access";
import { getSheet, listSheetRows } from "@/lib/knowledge/queries";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.sheets") };
}

export default async function SheetPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ t }, { id }, user] = await Promise.all([getI18n(), params, requireSection("sheets")]);
  const sheet = await getSheet(Number(id));
  if (!sheet || !canSee(sheet, user)) notFound();
  return (
    <div className="space-y-4">
      <BackLink href="/sheets">{t("nav.sheets")}</BackLink>
      <PageHeader title={sheet.title} description={sheet.description} />
      <SheetGrid key={sheet.id} sheet={sheet} rows={await listSheetRows(sheet.id)} canEdit={canChange(sheet, user, "sheet:write")} canControl={canControl(sheet, user)} />
    </div>
  );
}
