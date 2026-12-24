import type { SessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";

/** Pages of the control panel and the permissions that open them; any one is enough. */
export const ADMIN_TABS = [
  { href: "/admin", key: "overview", needs: ["workspace:manage"] },
  { href: "/admin/sections", key: "sections", needs: ["workspace:manage"] },
  { href: "/admin/content", key: "content", needs: ["workspace:manage"] },
  { href: "/admin/team", key: "team", needs: ["team:manage"] },
  { href: "/admin/integrations", key: "integrations", needs: ["integrations:manage", "alert:configure"] },
  { href: "/admin/workspace", key: "workspace", needs: ["workspace:manage"] },
  { href: "/admin/activity", key: "activity", needs: ["team:manage"] },
] as const;

export const adminTabsFor = (user: Pick<SessionUser, "role">) => ADMIN_TABS.filter((tab) => tab.needs.some((permission) => hasPermission(user.role, permission)));
