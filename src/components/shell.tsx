"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity as ActivityIcon,
  AlarmClock,
  Bell,
  BookOpen,
  Boxes,
  Check,
  CheckCheck,
  ChevronsLeft,
  CircleAlert,
  Command as CommandIcon,
  Globe,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Timer,
  UserCog,
  Webhook,
  X,
} from "lucide-react";
import { useDismiss } from "@/components/hooks";
import { I18nProvider, useI18n } from "@/components/i18n-provider";
import { WebGLBackground } from "@/components/webgl-background";
import { Avatar, Kbd } from "@/components/ui";
import { Brand } from "@/components/logo";
import { api } from "@/lib/client";
import { cn, relativeTime } from "@/lib/utils";
import type { SessionUser } from "@/lib/auth";

type NavItem = { href: string; labelKey: string; icon: ReactNode; badge?: number; exact?: boolean };

type NotificationRow = {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

function useClock() {
  const [now, setNow] = useState("--:--:--");
  useEffect(() => {
    const tick = () =>
      setNow(
        new Date().toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZone: "UTC",
        }),
      );
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/* ------------------------------------------------------------- notifications */

function NotificationsMenu({
  initialUnread,
  open,
  onClose,
}: {
  initialUnread: number;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [items, setItems] = useState<NotificationRow[] | null>(null);
  const [unread, setUnread] = useState(initialUnread);
  const [pending, setPending] = useState(false);
  const containerRef = useDismiss(onClose, open);

  useEffect(() => {
    if (!open) return;
    let active = true;
    api<{ items: NotificationRow[]; unread: number }>("/api/notifications").then((result) => {
      if (active && result.ok) {
        setItems(result.data.items);
        setUnread(result.data.unread);
      }
    });
    return () => {
      active = false;
    };
  }, [open]);

  const markRead = async (id?: number) => {
    setPending(true);
    await api("/api/notifications", { method: "POST", body: id ? { id } : { all: true } });
    const result = await api<{ items: NotificationRow[]; unread: number }>("/api/notifications");
    if (result.ok) {
      setItems(result.data.items);
      setUnread(result.data.unread);
    }
    setPending(false);
    router.refresh();
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => (open ? onClose() : undefined)}
        aria-label={t("nt.title")}
        className={cn(
          "relative flex size-9 items-center justify-center rounded-xl border transition",
          open
            ? "border-accent/50 bg-accent/10 text-accent"
            : "border-line bg-surface/60 text-muted hover:text-ink",
        )}
      >
        <Bell size={15} />
        {unread > 0 ? (
          <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="panel absolute right-0 z-40 mt-2 w-[340px] overflow-hidden animate-pop">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="text-[13.5px] font-semibold">{t("nt.title")}</p>
            <button
              onClick={() => markRead()}
              disabled={pending || unread === 0}
              className="btn btn-ghost btn-sm"
            >
              {pending ? <Loader2 size={12} className="animate-spin" /> : <CheckCheck size={12} />}
              {t("nt.markAllRead")}
            </button>
          </div>
          <div className="max-h-[54vh] overflow-y-auto">
            {items === null ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="skeleton h-12 w-full" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <p className="px-5 py-8 text-center">
                <span className="block text-[13px] font-medium">{t("nt.empty")}</span>
                <span className="mt-1 block text-[11.5px] text-faint">{t("nt.emptyDesc")}</span>
              </p>
            ) : (
              <ul className="divide-y divide-line/70">
                {items.map((item) => {
                  const isUnread = !item.readAt;
                  const content = (
                    <li
                      className={cn(
                        "group relative flex gap-3 px-4 py-3 transition",
                        isUnread ? "bg-accent/[0.05]" : "hover:bg-white/[0.02]",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-1.5 size-1.5 shrink-0 rounded-full",
                          isUnread ? "bg-accent" : "bg-line-strong",
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <p className={cn("truncate text-[13px]", isUnread ? "font-semibold text-ink" : "text-muted")}>
                          {item.title}
                        </p>
                        {item.body ? (
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-faint">
                            {item.body}
                          </p>
                        ) : null}
                        <p className="mt-1 font-mono text-[10px] text-faint">
                          {relativeTime(item.createdAt)}
                        </p>
                      </div>
                      {isUnread ? (
                        <button
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            void markRead(item.id);
                          }}
                          title={t("nt.markRead")}
                          className="mt-1 rounded-md p-1 text-faint opacity-0 transition group-hover:opacity-100 hover:text-accent"
                        >
                          <Check size={13} />
                        </button>
                      ) : null}
                    </li>
                  );
                  return item.href ? (
                    <Link key={item.id} href={item.href} onClick={onClose}>
                      {content}
                    </Link>
                  ) : (
                    <div key={item.id}>{content}</div>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------ locale switcher */

function LocaleSwitcher() {
  const { locale, setLocale, locales, meta, switching } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useDismiss(() => setOpen(false), open);

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setOpen((value) => !value)}
        aria-label="Language"
        className={cn(
          "flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[12px] transition",
          open
            ? "border-accent/50 bg-accent/10 text-accent"
            : "border-line bg-surface/60 text-muted hover:text-ink",
        )}
      >
        {switching ? <Loader2 size={13} className="animate-spin" /> : <Globe size={13} />}
        <span className="font-mono">{meta[locale].short}</span>
      </button>
      {open ? (
        <div className="panel absolute right-0 z-40 mt-2 w-44 overflow-hidden p-1.5 animate-pop">
          {locales.map((option) => (
            <button
              key={option}
              onClick={() => {
                setOpen(false);
                if (option !== locale) setLocale(option);
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition",
                option === locale ? "bg-accent/12 text-ink" : "text-muted hover:bg-white/5",
              )}
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-md border font-mono text-[10.5px] font-semibold",
                  option === locale
                    ? "border-accent/40 bg-accent/15 text-accent"
                    : "border-line bg-surface-2 text-faint",
                )}
              >
                {meta[option].short}
              </span>
              <span className="flex-1">{meta[option].label}</span>
              {option === locale ? <Check size={13} className="text-accent" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------- palette */

type SearchResults = {
  runbooks: { slug: string; title: string; category: string }[];
  incidents: { id: number; ref: string; title: string; status: string }[];
  services: { slug: string; name: string; status: string }[];
};

const EMPTY_RESULTS: SearchResults = { runbooks: [], incidents: [], services: [] };

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const containerRef = useDismiss(onClose, open);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS);
  const [loading, setLoading] = useState(false);
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- resets dialog state on open
      setQuery("");
      setResults(EMPTY_RESULTS);
      setCursor(0);
      const id = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(id);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const id = setTimeout(async () => {
      if (query.trim().length < 2) {
        setResults(EMPTY_RESULTS);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (res.ok) setResults((await res.json()) as SearchResults);
      } catch {
        /* aborted */
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(id);
      controller.abort();
    };
  }, [query, open]);

  const flat = useMemo(
    () => [
      ...results.runbooks.map((r) => ({
        key: `r-${r.slug}`,
        group: t("cmd.runbooks"),
        label: r.title,
        meta: r.category,
        href: `/runbooks/${r.slug}`,
      })),
      ...results.incidents.map((i) => ({
        key: `i-${i.id}`,
        group: t("cmd.incidents"),
        label: `${i.ref} · ${i.title}`,
        meta: i.status,
        href: `/incidents/${i.id}`,
      })),
      ...results.services.map((s) => ({
        key: `s-${s.slug}`,
        group: t("cmd.services"),
        label: s.name,
        meta: s.status,
        href: `/services/${s.slug}`,
      })),
    ],
    [results, t],
  );

  const go = useCallback(
    (href: string) => {
      onClose();
      router.push(href);
    },
    [onClose, router],
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-[12vh] backdrop-blur-sm animate-fade-in">
      <div className="panel w-full max-w-xl overflow-hidden animate-pop" ref={containerRef}>
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search size={16} className="text-accent" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((c) => Math.min(c + 1, Math.max(flat.length - 1, 0)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((c) => Math.max(c - 1, 0));
              } else if (e.key === "Enter" && flat[cursor]) {
                e.preventDefault();
                go(flat[cursor].href);
              }
            }}
            placeholder={t("cmd.placeholder")}
            className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-faint"
          />
          {loading ? (
            <span className="size-3 animate-spin rounded-full border border-accent border-t-transparent" />
          ) : null}
          <Kbd>esc</Kbd>
        </div>
        <div className="max-h-[46vh] overflow-y-auto p-2">
          {query.trim().length < 2 ? (
            <div className="px-3 py-2">
              <p className="label mb-2">{t("cmd.quickJump")}</p>
              {[
                { label: t("cmd.goDashboard"), href: "/" },
                { label: t("cmd.goOpenIncidents"), href: "/incidents?status=open" },
                { label: t("cmd.goNewIncident"), href: "/incidents/new" },
                { label: t("cmd.goRunbooks"), href: "/runbooks" },
                { label: t("cmd.goOncall"), href: "/oncall" },
                { label: t("cmd.goReminders"), href: "/reminders" },
              ].map((item) => (
                <button
                  key={item.href}
                  onClick={() => go(item.href)}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] text-muted transition hover:bg-white/5 hover:text-ink"
                >
                  {item.label}
                  <span className="font-mono text-[10px] text-faint">↵</span>
                </button>
              ))}
            </div>
          ) : flat.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-faint">
              {t("cmd.noMatch", { query })}
            </p>
          ) : (
            flat.map((item, index) => (
              <button
                key={item.key}
                onMouseEnter={() => setCursor(index)}
                onClick={() => go(item.href)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-[13px] transition",
                  index === cursor ? "bg-accent/12 text-ink" : "text-muted hover:bg-white/5",
                )}
              >
                <span className="min-w-0 truncate">
                  <span className="label mr-2">{item.group}</span>
                  {item.label}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-faint">{item.meta}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- sidebar */

function SidebarContent({
  user,
  openIncidents,
  sev1,
  collapsed,
  canManageTeam,
  canManageIntegrations,
  onNavigate,
}: {
  user: SessionUser;
  openIncidents: number;
  sev1: number;
  collapsed: boolean;
  canManageTeam: boolean;
  canManageIntegrations: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  const pathname = usePathname();

  const sections: { title: string; items: NavItem[] }[] = [
    {
      title: t("nav.command"),
      items: [
        { href: "/", labelKey: "nav.dashboard", icon: <LayoutDashboard size={16} />, exact: true },
        { href: "/incidents", labelKey: "nav.incidents", icon: <CircleAlert size={16} />, badge: openIncidents },
        { href: "/reminders", labelKey: "rem.title", icon: <AlarmClock size={16} /> },
      ],
    },
    {
      title: t("nav.knowledge"),
      items: [
        { href: "/runbooks", labelKey: "nav.runbooks", icon: <BookOpen size={16} /> },
        { href: "/services", labelKey: "nav.services", icon: <Boxes size={16} /> },
      ],
    },
    {
      title: t("nav.operations"),
      items: [
        { href: "/oncall", labelKey: "nav.oncall", icon: <Timer size={16} /> },
        { href: "/activity", labelKey: "nav.activity", icon: <ActivityIcon size={16} /> },
      ],
    },
    {
      title: t("nav.account"),
      items: [{ href: "/profile", labelKey: "nav.profile", icon: <UserCog size={16} /> }],
    },
  ];

  if (canManageTeam || canManageIntegrations) {
    const items: NavItem[] = [];
    if (canManageTeam) items.push({ href: "/team", labelKey: "nav.team", icon: <ShieldCheck size={16} /> });
    if (canManageIntegrations)
      items.push({ href: "/integrations", labelKey: "nav.integrations", icon: <Webhook size={16} /> });
    sections.push({ title: t("nav.administration"), items });
  }

  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <Link href="/" onClick={onNavigate} className="group flex items-center gap-3 px-1">
        <Brand size={36} showWordmark={!collapsed} subtitle={collapsed ? undefined : "self-hosted ops console"} />
      </Link>

      <nav className="flex-1 space-y-5 overflow-y-auto">
        {sections.map((section) => (
          <div key={section.title}>
            {!collapsed && <p className="label mb-2 px-3">{section.title}</p>}
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const active = item.exact
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    data-active={active}
                    title={collapsed ? t(item.labelKey) : undefined}
                    className="nav-item"
                  >
                    {item.icon}
                    {!collapsed && <span className="flex-1 truncate">{t(item.labelKey)}</span>}
                    {!collapsed && item.badge ? (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold",
                          sev1 > 0
                            ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/30"
                            : "bg-accent/15 text-accent ring-1 ring-accent/25",
                        )}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="space-y-2">
          <Link
            href="/status"
            target="_blank"
            className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-canvas-2/70 px-3.5 py-2.5 text-[11.5px] text-muted transition hover:border-accent/40 hover:text-accent"
          >
            {t("nav.statusPage")}
            <span className="font-mono text-[10px] text-faint">↗</span>
          </Link>
          <div className="rounded-2xl border border-line bg-canvas-2/70 p-3">
            <div className="flex items-center gap-2 text-[11px] text-faint">
              <ShieldCheck size={13} className="text-ok" />
              <span className="font-mono">v1.2.0 · docker</span>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-faint">{t("nav.selfHosted")}</p>
            <div className="mt-3 space-y-1 border-t border-line/70 pt-2.5 font-mono text-[10px] text-faint">
              <p>
                <Kbd>⌘K</Kbd> {t("sc.search")}
              </p>
              <p>
                <Kbd>⇧I</Kbd> {t("sc.declare")}
              </p>
              <p>
                <Kbd>⇧R</Kbd> {t("sc.shortcuts")}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- topbar */

function Topbar({
  user,
  openIncidents,
  unread,
  onMenu,
  onSearch,
  onNotifications,
  notificationsOpen,
}: {
  user: SessionUser;
  openIncidents: number;
  unread: number;
  onMenu: () => void;
  onSearch: () => void;
  onNotifications: () => void;
  notificationsOpen: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const clock = useClock();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuRef = useDismiss(() => setMenuOpen(false), menuOpen);

  const logout = async () => {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-canvas/80 backdrop-blur-xl">
      <div className="flex h-14 items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <button onClick={onMenu} className="btn btn-ghost btn-sm lg:hidden" aria-label="Menu">
          <Menu size={16} />
        </button>

        <button
          onClick={onSearch}
          className="group hidden items-center gap-2 rounded-xl border border-line bg-surface/70 px-3 py-1.5 text-xs text-faint transition hover:border-line-strong hover:text-muted sm:flex"
        >
          <Search size={13} />
          <span>{t("common.searchEverything")}</span>
          <span className="ml-6 flex items-center gap-1">
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div className="hidden items-center gap-2 rounded-xl border border-line bg-surface/60 px-3 py-1.5 md:flex">
            <span className="label">utc</span>
            <span className="font-mono text-xs text-ink tabular-nums">{clock}</span>
          </div>

          <Link
            href="/incidents?status=open"
            className="relative hidden size-9 items-center justify-center rounded-xl border border-line bg-surface/60 text-muted transition hover:text-ink sm:flex"
            aria-label={t("nav.incidents")}
          >
            <CircleAlert size={15} />
            {openIncidents > 0 ? (
              <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white">
                {openIncidents}
              </span>
            ) : null}
          </Link>

          <NotificationsMenu
            initialUnread={unread}
            open={notificationsOpen}
            onClose={() => onNotifications()}
          />

          <LocaleSwitcher />

          <Link href="/incidents/new" className="btn btn-primary btn-sm">
            <Plus size={15} />
            <span className="hidden sm:inline">{t("inc.declare")}</span>
            <span className="sm:hidden">INC</span>
          </Link>

          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((value) => !value)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className={cn(
                "flex items-center gap-2 rounded-xl border p-1 pr-2 transition",
                menuOpen
                  ? "border-accent/50 bg-accent/10"
                  : "border-line bg-surface/60 hover:border-line-strong",
              )}
            >
              <Avatar name={user.name} accent={user.accent} size={28} />
              <span className="hidden max-w-24 truncate text-xs text-muted sm:block">{user.name}</span>
            </button>
            {menuOpen ? (
              <div
                role="menu"
                className="panel absolute right-0 z-40 mt-2 w-56 overflow-hidden animate-pop"
              >
                <div className="border-b border-line px-4 py-3">
                  <p className="truncate text-sm font-semibold">{user.name}</p>
                  <p className="truncate text-xs text-faint">{user.email}</p>
                  <p className="label mt-2">
                    {user.role} {user.team ? `· ${user.team}` : ""}
                  </p>
                </div>
                <div className="p-2">
                  <Link
                    href="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-muted transition hover:bg-white/5 hover:text-ink"
                  >
                    <UserCog size={14} /> {t("nav.profile")}
                  </Link>
                  <Link
                    href="/status"
                    target="_blank"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-muted transition hover:bg-white/5 hover:text-ink"
                  >
                    <CommandIcon size={14} /> {t("nav.statusPage")}
                  </Link>
                  <button
                    onClick={logout}
                    disabled={loggingOut}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] text-rose-300 transition hover:bg-rose-500/10"
                  >
                    <LogOut size={14} />
                    {loggingOut ? t("common.signingOut") : t("common.signOut")}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------- app shell */

export function AppShell({
  user,
  locale,
  openIncidents,
  sev1,
  unread,
  canManageTeam,
  canManageIntegrations,
  children,
}: {
  user: SessionUser;
  locale: "uz" | "en" | "ru";
  openIncidents: number;
  sev1: number;
  unread: number;
  canManageTeam: boolean;
  canManageIntegrations: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- closes overlays on route change
    setMobileOpen(false);
    setNotificationsOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((value) => !value);
        return;
      }
      if (event.key === "Escape") {
        setPaletteOpen(false);
        setNotificationsOpen(false);
        return;
      }
      if (!event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (target?.isContentEditable) return;

      const shortcuts: Record<string, string> = {
        I: "/incidents/new",
        R: "/runbooks",
        D: "/",
        O: "/oncall",
        A: "/reminders",
      };
      const href = shortcuts[event.key.toUpperCase()];
      if (href) {
        event.preventDefault();
        router.push(href);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return (
    <I18nProvider locale={locale}>
      <WebGLBackground />
      <div className="flex min-h-dvh">
        <aside
          className={cn(
            "sticky top-0 hidden h-dvh shrink-0 border-r border-line/80 bg-canvas-2/60 backdrop-blur-xl transition-[width] duration-300 lg:block",
            collapsed ? "w-[76px]" : "w-[252px]",
          )}
        >
          <div className="h-full overflow-hidden">
            <SidebarContent
              user={user}
              openIncidents={openIncidents}
              sev1={sev1}
              collapsed={collapsed}
              canManageTeam={canManageTeam}
              canManageIntegrations={canManageIntegrations}
            />
          </div>
          <button
            onClick={() => setCollapsed((value) => !value)}
            className="absolute -right-3 top-20 hidden size-6 items-center justify-center rounded-full border border-line bg-surface-2 text-faint transition hover:text-ink lg:flex"
            aria-label="Toggle sidebar"
          >
            <ChevronsLeft size={13} className={cn("transition-transform", collapsed && "rotate-180")} />
          </button>
        </aside>

        {mobileOpen ? (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="w-[264px] border-r border-line bg-canvas-2 animate-fade-in">
              <SidebarContent
                user={user}
                openIncidents={openIncidents}
                sev1={sev1}
                collapsed={false}
                canManageTeam={canManageTeam}
                canManageIntegrations={canManageIntegrations}
                onNavigate={() => setMobileOpen(false)}
              />
            </div>
            <div
              className="flex-1 bg-black/70 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            >
              <button className="btn btn-ghost btn-sm m-4" aria-label="Close navigation">
                <X size={16} />
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar
            user={user}
            openIncidents={openIncidents}
            unread={unread}
            onMenu={() => setMobileOpen(true)}
            onSearch={() => setPaletteOpen(true)}
            onNotifications={() => setNotificationsOpen((value) => !value)}
            notificationsOpen={notificationsOpen}
          />
          <main className="relative flex-1">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-72 aurora-strong opacity-60" />
            <div key={pathname} className="page-enter relative mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8">
              {children}
            </div>
          </main>
        </div>

        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      </div>
    </I18nProvider>
  );
}
