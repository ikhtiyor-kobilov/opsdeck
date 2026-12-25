import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { AppShell } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";
import { resolveLocale, translate } from "@/lib/i18n";
import { getPulse } from "@/lib/ops/queries";
import { ADMIN_PERMISSIONS, hasPermission } from "@/lib/rbac";
import { openSections } from "@/lib/sections";
import { getSettings } from "@/lib/settings";
import { SIDEBAR_COOKIE, THEME_COOKIE, isTheme } from "@/lib/theme";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await ensureBootstrap();
  const user = await requireUser();

  const [locale, jar, settings] = await Promise.all([resolveLocale(), cookies(), getSettings()]);
  const open = openSections(settings.sections, user.role);
  const pulse = await getPulse(user.id, new Set(open));
  const theme = jar.get(THEME_COOKIE)?.value;
  return (
    <AppShell
      user={user}
      roleLabel={translate(locale, `role.${user.role}`)}
      locale={locale}
      pulse={pulse}
      theme={isTheme(theme) ? theme : "night"}
      collapsed={jar.get(SIDEBAR_COOKIE)?.value === "compact"}
      statusPage={settings.statusPagePublic}
      effects={user.preferences.effects ?? settings.effects}
      workspaceName={settings.workspaceName}
      open={open}
      can={{
        approve: hasPermission(user.role, "change:approve"),
        admin: ADMIN_PERMISSIONS.some((permission) => hasPermission(user.role, permission)),
        incident: hasPermission(user.role, "incident:command"),
        note: hasPermission(user.role, "note:write"),
        task: hasPermission(user.role, "task:manage"),
        document: hasPermission(user.role, "document:write"),
        sheet: hasPermission(user.role, "sheet:write"),
        runbook: hasPermission(user.role, "content:write"),
        change: hasPermission(user.role, "change:request"),
        deployment: hasPermission(user.role, "deployment:write"),
        monitor: hasPermission(user.role, "monitor:manage"),
        asset: hasPermission(user.role, "asset:write"),
      }}
    >
      {children}
    </AppShell>
  );
}
