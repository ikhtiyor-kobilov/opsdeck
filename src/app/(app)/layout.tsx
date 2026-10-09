import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { AppShell } from "@/components/shell";
import { getCurrentUser } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";
import { resolveLocale } from "@/lib/i18n";
import { listNotifications } from "@/lib/notifications";
import { hasPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

async function getNavCounts() {
  const result = await db.execute(sql`
    select
      count(*) filter (where status <> 'resolved')::int as open_total,
      count(*) filter (where severity = 'sev1' and status <> 'resolved')::int as sev1_total
    from incidents
  `);
  const row = (result.rows as { open_total: number; sev1_total: number }[])[0];
  return { openTotal: Number(row?.open_total ?? 0), sev1Total: Number(row?.sev1_total ?? 0) };
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  await ensureBootstrap();
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [counts, notifications, locale] = await Promise.all([
    getNavCounts(),
    listNotifications(user.id, 1),
    resolveLocale(),
  ]);

  return (
    <AppShell
      user={user}
      locale={locale}
      openIncidents={counts.openTotal}
      sev1={counts.sev1Total}
      unread={notifications.unread}
      canManageTeam={hasPermission(user.role, "team:manage")}
      canManageIntegrations={hasPermission(user.role, "integrations:manage")}
    >
      {children}
    </AppShell>
  );
}
