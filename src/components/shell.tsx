"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  ChevronRight,
  BellRing,
  CheckCheck,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Siren,
  Sun,
  SunMoon,
  X,
} from "lucide-react";
import { ConsoleProvider, useConsole, type Abilities } from "@/components/console-context";
import { useDismiss } from "@/components/hooks";
import { I18nProvider, useI18n } from "@/components/i18n-provider";
import { ToastProvider } from "@/components/form";
import { Brand } from "@/components/logo";
import { PulseProvider, usePulse } from "@/components/pulse";
import { SectionIcon } from "@/components/section-icon";
import { Time } from "@/components/time";
import { Avatar, Kbd } from "@/components/ui";
import { api } from "@/lib/client";
import { LOCALES, LOCALE_META, type Locale } from "@/lib/dictionaries";
import type { SessionUser } from "@/lib/auth";
import type { Pulse } from "@/lib/ops/queries";
import type { SearchHit } from "@/lib/ops/search";
import { SECTION_GROUPS, menuSections, sectionFamily, type SectionGroup, type SectionKey } from "@/lib/sections";
import type { Density, Effects } from "@/lib/preferences";
import { SIDEBAR_COOKIE, applyLook, applyTheme, type Theme } from "@/lib/theme";
import { formatInZone } from "@/lib/time";
import { cn } from "@/lib/utils";

const ICON = 17;

/**
 * The first paint reads the look from cookies. On a new device they are missing
 * or old, so the account's own choice is written over them here.
 */
function useLook(effects: Effects, density: Density) {
  useEffect(() => applyLook({ effects, density }), [effects, density]);
}

/* ------------------------------------------------------------ navigation */

type NavItem = { href: string; label: string; icon: ReactNode; count?: number; urgent?: boolean; family?: string[] };

const URGENT = new Set<SectionKey>(["alerts", "monitors", "backups"]);
const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

function useNavigation(): { title: string; items: NavItem[] }[] {
  const { t } = useI18n();
  const { pulse } = usePulse();
  const { shown, can } = useConsole();
  const counts: Partial<Record<SectionKey, number>> = { tasks: pulse.tasks, incidents: pulse.incidents, alerts: pulse.firing, changes: can.approve ? pulse.approvals : 0, monitors: pulse.monitorsDown, backups: pulse.backupsBad };
  const groups = (Object.keys(SECTION_GROUPS) as SectionGroup[]).map((group) => ({
    title: t(`nav.${group}`),
    items: menuSections(SECTION_GROUPS[group], shown).map((key) => ({
      href: `/${key}`,
      label: t(`nav.${key}`),
      icon: <SectionIcon section={key} size={ICON} />,
      count: counts[key],
      urgent: URGENT.has(key),
      family: sectionFamily(key).map((member) => `/${member}`),
    })),
  }));
  return [
    { title: "", items: [{ href: "/", label: t("nav.deck"), icon: <LayoutDashboard size={ICON} /> }] },
    ...groups.filter((group) => group.items.length > 0),
    {
      title: t("nav.system"),
      items: [...(can.admin ? [{ href: "/admin", label: t("nav.admin"), icon: <SlidersHorizontal size={ICON} /> }] : []), { href: "/settings", label: t("nav.settings"), icon: <Settings2 size={ICON} /> }],
    },
  ];
}

function Sidebar({ compact, name, onNavigate }: { compact?: boolean; name: string; onNavigate?: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const sections = useNavigation();
  return (
    <div className="flex h-full flex-col">
      <Link href="/" onClick={onNavigate} className={cn("flex h-14 shrink-0 items-center border-b border-line", compact ? "justify-center" : "px-5")}>
        <Brand size={28} showWordmark={!compact} name={name} />
      </Link>
      <nav aria-label={t("common.menu")} className="flex-1 space-y-3 overflow-y-auto py-2.5 pl-3 pr-1 [scrollbar-gutter:stable] [scrollbar-width:thin]">
        {sections.map((section) => (
          <div key={section.title}>
            {!section.title ? null : compact ? <div className="mx-2 mb-2 border-t border-line" /> : <p className="mb-1 px-2.5 text-[12px] font-medium text-faint">{section.title}</p>}
            <ul className="space-y-px">
              {section.items.map((item) => {
                const active = item.href === "/" ? pathname === "/" : (item.family ?? [item.href]).some((href) => under(pathname, href));
                return (
                  <li key={item.href}>
                    <Link href={item.href} onClick={onNavigate} data-active={active} aria-current={active ? "page" : undefined} title={compact ? item.label : undefined} className={cn("nav-item relative", compact && "justify-center px-0")}>
                      {item.icon}
                      {compact ? <span className="sr-only">{item.label}</span> : <span className="flex-1 truncate">{item.label}</span>}
                      {item.count ? (
                        <span
                          className={cn(
                            "figure min-w-5 rounded-tag px-1.5 text-center text-[12px] leading-5",
                            compact && "absolute right-0 top-0 min-w-0 px-1 leading-4",
                            item.urgent ? "bg-fire text-white" : "bg-surface-2 text-muted",
                          )}
                        >
                          {item.count}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      {compact ? null : <OnDuty onNavigate={onNavigate} />}
    </div>
  );
}

/** Who picks up the phone right now. The first thing anybody asks when something breaks. */
function OnDuty({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useI18n();
  const { pulse } = usePulse();
  if (pulse.onCall.length === 0) return null;
  return (
    <Link href="/oncall" onClick={onNavigate} className="block border-t border-line px-5 py-3 transition-colors hover:bg-surface-2">
      <span className="block text-[12px] text-faint">{t("oc.now")}</span>
      {pulse.onCall.map((row) => (
        <span key={row.schedule} className="mt-1 flex items-baseline justify-between gap-3 text-[13px]">
          <span className={cn("truncate font-medium", !row.person && "text-danger")}>{row.person ?? t("oc.nobody")}</span>
          <span className="max-w-[45%] shrink-0 truncate text-muted">{row.schedule}</span>
        </span>
      ))}
    </Link>
  );
}

/* ---------------------------------------------------------------- topbar */

/** Where this page belongs. The page's own heading says the rest. */
function Crumb() {
  const pathname = usePathname();
  const sections = useNavigation();
  const here = sections.find((section) => section.title && section.items.some((item) => (item.family ?? [item.href]).some((href) => under(pathname, href))));
  const item = here?.items.find((entry) => (entry.family ?? [entry.href]).some((href) => under(pathname, href)));
  if (!here || !item) return null;
  return (
    <p className="hidden min-w-0 items-center gap-2 text-[13px] text-muted xl:flex">
      <span className="truncate">{here.title}</span>
      <ChevronRight size={14} className="shrink-0 text-faint" />
      <Link href={item.href} className="truncate text-ink hover:underline">
        {item.label}
      </Link>
    </p>
  );
}

/** Everything a person can start from anywhere. Shared by the button and the palette. */
function useCreate(): { href: string; label: string; section: SectionKey }[] {
  const { t } = useI18n();
  const { open, can } = useConsole();
  const all: { section: SectionKey; can: boolean; href: string; label: string }[] = [
    { section: "incidents", can: can.incident, href: "/incidents/new", label: t("inc.declare") },
    { section: "changes", can: can.change, href: "/changes?new=1", label: t("ch.new") },
    { section: "deployments", can: can.deployment, href: "/deployments?new=1", label: t("dep.new") },
    { section: "tasks", can: can.task, href: "/tasks?new=1", label: t("tk.new") },
    { section: "monitors", can: can.monitor, href: "/monitors?new=1", label: t("mon.new") },
    { section: "assets", can: can.asset, href: "/assets?new=1", label: t("as.new") },
    { section: "runbooks", can: can.runbook, href: "/runbooks/new", label: t("rb.new") },
    { section: "documents", can: can.document, href: "/documents/new", label: t("doc.new") },
  ];
  return all.filter((item) => item.can && open.has(item.section));
}

function CreateMenu() {
  const { t } = useI18n();
  const items = useCreate();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(useCallback(() => setOpen(false), []), open);
  if (items.length === 0) return null;
  return (
    <div className="relative max-sm:hidden" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="btn btn-primary">
        <Plus size={ICON} /> {t("common.create")}
      </button>
      {open ? (
        <div className="panel panel-solid absolute right-0 z-40 mt-2 w-64 animate-pop p-1.5">
          {items.map((item) => (
            <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className="nav-item">
              <SectionIcon section={item.section} size={ICON} /> {item.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Tashkent for everybody, whatever zone the account uses for its records. */
function Clock() {
  const { t } = useI18n();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the server cannot know what the reader's clock says
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="mr-1 flex shrink-0 items-baseline gap-2 whitespace-nowrap text-[13px] text-muted sm:mr-2">
      <span className="max-md:sr-only">{t("common.tashkent")}</span>
      <span className="figure text-[14px] text-ink">{now ? formatInZone(now, "Asia/Tashkent", "time") : "--:--"}</span>
    </div>
  );
}

function AlarmIndicator() {
  const { t } = useI18n();
  const { pulse } = usePulse();
  const live = pulse.firing > 0;
  const status = live ? t("al.unacknowledged") : t("al.allClear");
  return (
    <Link href="/alerts" aria-live="polite" title={status} className={cn("btn shrink-0 px-2.5", live ? "border-fire/60 bg-fire/15 text-danger hover:bg-fire/25" : "btn-ghost")}>
      <Siren size={ICON} />
      {live ? <span className="figure">{pulse.firing}</span> : null}
      <span className="sr-only">{status}</span>
    </Link>
  );
}

type NotificationRow = { id: number; title: string; body: string | null; href: string | null; readAt: string | null; createdAt: string };

function Notifications() {
  const { t } = useI18n();
  const router = useRouter();
  const { pulse } = usePulse();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Reading here is instant; the badge from the pulse follows seconds later.
  const [cleared, setCleared] = useState(0);
  const ref = useDismiss(useCallback(() => setOpen(false), []), open);
  const unread = items ? items.filter((item) => !item.readAt).length : Math.max(pulse.unread - cleared, 0);

  const load = async () => {
    const result = await api<{ items: NotificationRow[] }>("/api/notifications");
    if (result.ok) setItems(result.data.items);
    setFailed(!result.ok);
  };
  const toggle = () => {
    if (!open) {
      setFailed(false);
      void load();
    } else setItems(null);
    setOpen(!open);
  };
  const markAll = async () => {
    setItems((list) => list?.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })) ?? null);
    setCleared(pulse.unread);
    await api("/api/notifications", { method: "POST", body: { all: true } });
  };
  const visit = (item: NotificationRow) => {
    setOpen(false);
    if (!item.readAt) void api("/api/notifications", { method: "POST", body: { id: item.id } });
    if (item.href) router.push(item.href);
  };

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={t("nt.title")} className="btn btn-ghost relative px-2.5">
        {unread > 0 ? <BellRing size={ICON} /> : <Bell size={ICON} />}
        {unread > 0 ? <span className="figure absolute -right-1.5 -top-1.5 min-w-[18px] rounded-tag bg-accent px-1 text-center text-[12px] leading-[17px] text-accent-ink">{unread > 99 ? "99+" : unread}</span> : null}
      </button>
      {open ? (
        <div className="panel panel-solid absolute right-0 z-40 mt-2 w-[min(380px,calc(100vw-24px))] animate-pop overflow-hidden max-sm:fixed max-sm:inset-x-3 max-sm:w-auto">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
            <p className="text-[16px] font-semibold">{t("nt.title")}</p>
            <button type="button" onClick={markAll} disabled={unread === 0} className="btn btn-ghost btn-sm">
              <CheckCheck size={15} /> {t("nt.markAllRead")}
            </button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {failed ? (
              <p role="alert" className="px-4 py-7 text-[14px] text-danger">{t("nt.failed")}</p>
            ) : items === null ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="skeleton h-11" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <p className="px-4 py-7 text-[14px] text-muted">{t("nt.emptyDesc")}</p>
            ) : (
              <ul className="divide-y divide-line">
                {items.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => visit(item)} className={cn("flex w-full gap-3 px-4 py-2.5 text-left hover:bg-surface-2", item.readAt && "text-muted")}>
                      <span className={cn("lamp mt-1.5", !item.readAt && "bg-accent")} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-[14px]", !item.readAt && "font-semibold")}>{item.title}</span>
                        {item.body ? <span className="line-clamp-2 block text-[13px] text-muted">{item.body}</span> : null}
                      </span>
                      <Time value={item.createdAt} style="relative" className="shrink-0 text-[13px] text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode; title: string }[]; onChange: (value: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-control border border-line-strong p-0.5">
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} aria-label={option.title} title={option.title} onClick={() => onChange(option.value)} className={cn("flex h-8 flex-1 items-center justify-center rounded-tag px-2.5 text-[13px] font-medium transition-colors", option.value === value ? "bg-surface-2 text-ink ring-1 ring-line-strong" : "text-muted hover:text-ink")}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

function UserMenu({ user, roleLabel, initialTheme, statusPage }: { user: SessionUser; roleLabel: string; initialTheme: Theme; statusPage: boolean }) {
  const { t, locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(initialTheme);
  const [leaving, setLeaving] = useState(false);
  const ref = useDismiss(useCallback(() => setOpen(false), []), open);

  // The system may change its theme while the console is open.
  useEffect(() => {
    if (theme !== "auto") return;
    const system = window.matchMedia("(prefers-color-scheme: light)");
    const follow = () => applyTheme("auto");
    system.addEventListener("change", follow);
    return () => system.removeEventListener("change", follow);
  }, [theme]);

  const logout = async () => {
    setLeaving(true);
    await api("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  };

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={user.name} className="flex rounded-control">
        <Avatar name={user.name} accent={user.accent} size={36} />
      </button>
      {open ? (
        <div className="panel panel-solid absolute right-0 z-40 mt-2 w-64 animate-pop">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-[14px] font-semibold">{user.name}</p>
            <p className="truncate text-[13px] text-muted">{roleLabel}</p>
          </div>
          <div className="space-y-2 border-b border-line p-3">
            <Segmented
              label={t("common.theme")}
              value={theme}
              onChange={(next) => {
                setTheme(next);
                applyTheme(next);
              }}
              options={[
                { value: "auto", label: <SunMoon size={16} />, title: t("common.themeAuto") },
                { value: "day", label: <Sun size={16} />, title: t("common.themeDay") },
                { value: "night", label: <Moon size={16} />, title: t("common.themeNight") },
              ]}
            />
            <Segmented<Locale> label={t("common.language")} value={locale} onChange={setLocale} options={LOCALES.map((option) => ({ value: option, label: LOCALE_META[option].short, title: LOCALE_META[option].label }))} />
          </div>
          <div className="p-2">
            <Link href="/settings" onClick={() => setOpen(false)} className="nav-item">
              <Settings2 size={ICON} /> {t("nav.settings")}
            </Link>
            {statusPage ? (
              <a href="/status" target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className="nav-item">
                <Activity size={ICON} /> {t("st.title")}
              </a>
            ) : null}
            <button type="button" onClick={logout} disabled={leaving} className="nav-item w-full">
              {leaving ? <Loader2 size={ICON} className="animate-spin" /> : <LogOut size={ICON} />} {t("common.signOut")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------------- palette */

type Shortcut = { letter: string; href: string; label: string; section?: SectionKey };
const SHORTCUTS: Shortcut[] = [
  { letter: "D", href: "/", label: "nav.deck" },
  { letter: "A", href: "/alerts", label: "nav.alerts", section: "alerts" },
  { letter: "S", href: "/services", label: "nav.services", section: "services" },
  { letter: "M", href: "/monitors", label: "nav.monitors", section: "monitors" },
  { letter: "R", href: "/runbooks", label: "nav.runbooks", section: "runbooks" },
  { letter: "T", href: "/tasks", label: "nav.tasks", section: "tasks" },
  { letter: "N", href: "/notes", label: "nav.notes", section: "notes" },
  { letter: "I", href: "/incidents/new", label: "inc.declare", section: "incidents" },
];

/** Only the shortcuts that lead somewhere this person may go. */
function useShortcuts() {
  const { open, can } = useConsole();
  return SHORTCUTS.filter(({ letter, section }) => (!section || open.has(section)) && (letter !== "I" || can.incident));
}

function Palette({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const { shown: openKeys } = useConsole();
  const sections = useNavigation();
  const shortcuts = useShortcuts();
  const create = useCreate();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; hits: SearchHit[] }>({ query: "", hits: [] });
  const [cursor, setCursor] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const text = query.trim();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (text.length < 2) return;
    const controller = new AbortController();
    const id = setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(text)}`, { signal: controller.signal });
        if (response.ok) setFound({ query: text, hits: ((await response.json()) as { results: SearchHit[] }).results });
      } catch {
        /* superseded by the next keystroke */
      }
    }, 150);
    return () => {
      clearTimeout(id);
      controller.abort();
    };
  }, [text]);

  const named = (kind: string, items: { href: string; label: string }[]) =>
    items.filter((item) => item.label.toLowerCase().includes(text.toLowerCase())).map((item) => ({ key: `${kind}${item.href}`, href: item.href, title: item.label, hint: null as string | null, kind }));
  const pages = [
    ...named("page", [...sections.flatMap((section) => section.items), ...[...openKeys].filter((key) => sectionFamily(key)[0] !== key).map((key) => ({ href: `/${key}`, label: t(`nav.${key}`) }))]),
    ...named("action", create),
  ];
  // Results of the previous words stay visible while the next ones load, but Enter must not open one of them.
  const hits = text.length >= 2 ? found.hits.map((hit, index) => ({ ...hit, key: `${hit.kind}-${index}` })) : [];
  const rows = [...hits, ...pages];
  const searching = text.length >= 2 && found.query !== text;
  const active = Math.min(cursor, Math.max(rows.length - 1, 0));

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, rows.length]);

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
      aria-label={t("common.search")}
      className="panel panel-solid mx-auto mt-[12vh] w-[min(640px,calc(100vw-24px))] max-w-none animate-pop overflow-hidden p-0"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        {searching ? <Loader2 size={18} className="animate-spin text-muted" /> : <Search size={18} className="text-muted" />}
        <input
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setCursor(Math.min(active + 1, rows.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setCursor(Math.max(active - 1, 0));
            } else if (event.key === "Enter" && rows[active]) {
              event.preventDefault();
              if (!searching) go(rows[active].href);
            }
          }}
          role="combobox"
          aria-expanded
          aria-controls="palette-rows"
          aria-activedescendant={rows[active] ? `palette-${active}` : undefined}
          aria-label={t("common.search")}
          placeholder={t("cmd.placeholder")}
          className="h-14 w-full bg-transparent text-[16px] outline-none placeholder:text-faint"
        />
      </div>
      <ul ref={list} id="palette-rows" role="listbox" aria-label={t("common.search")} className="max-h-[50vh] overflow-y-auto p-2">
        {rows.map((row, index) => (
          <li key={row.key} id={`palette-${index}`} role="option" aria-selected={index === active}>
            <button type="button" tabIndex={-1} onMouseMove={() => setCursor(index)} onClick={() => go(row.href)} className={cn("flex w-full items-baseline gap-3 rounded-control px-3 py-2.5 text-left", index === active && "bg-accent text-accent-ink")}>
              <span className={cn("label w-20 shrink-0 truncate", index === active && "text-accent-ink")}>{t(`cmd.kind.${row.kind}`)}</span>
              <span className="min-w-0 flex-1 truncate text-[14px]">{row.title}</span>
              {row.hint ? <span className={cn("figure shrink-0 text-[12px]", index !== active && "text-muted")}>{row.hint}</span> : null}
            </button>
          </li>
        ))}
        {rows.length === 0 && !searching ? <li className="px-3 py-6 text-[14px] text-muted">{t("cmd.noMatch", { query: text })}</li> : null}
      </ul>
      <div className="hidden flex-wrap gap-x-5 gap-y-1.5 border-t border-line px-4 py-2.5 text-[13px] text-muted sm:flex">
        {shortcuts.map(({ letter, label }) => (
          <span key={letter}>
            <Kbd>Shift {letter}</Kbd> {t(label)}
          </span>
        ))}
      </div>
    </dialog>
  );
}

/* ----------------------------------------------------------------- shell */

/** The navigation of a phone. A real modal: Escape closes it and focus stays inside. */
function Drawer({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    // A phone turned sideways may get the full sidebar, and the drawer would stay over it.
    const wide = window.matchMedia("(min-width: 1024px)");
    const close = () => dialog.current?.close();
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, []);
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={label} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none animate-fade-in bg-transparent p-0 open:flex">
      {children}
    </dialog>
  );
}

type ShellProps = {
  user: SessionUser;
  roleLabel: string;
  theme: Theme;
  /** Remembered per browser: a large monitor and a laptop want different things. */
  collapsed: boolean;
  statusPage: boolean;
  /** The account's own choice, or the workspace default. */
  effects: Effects;
  workspaceName: string;
  children: ReactNode;
};

function Frame({ user, roleLabel, theme, collapsed, statusPage, effects, workspaceName, children }: ShellProps) {
  const { t } = useI18n();
  useLook(effects, user.preferences.density);
  const { open } = useConsole();
  const shortcuts = useShortcuts();
  const router = useRouter();
  const pathname = usePathname();
  const [menu, setMenu] = useState<string | null>(null);
  const [compact, setCompact] = useState(collapsed);
  const [palette, setPalette] = useState(false);
  // Bound to the path it was opened on, so navigating closes it.
  const menuOpen = menu === pathname;
  const toggleCompact = () => {
    document.cookie = `${SIDEBAR_COOKIE}=${compact ? "full" : "compact"}; path=/; max-age=31536000; samesite=lax`;
    setCompact(!compact);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette(true);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable], dialog")) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "/") {
        event.preventDefault();
        setPalette(true);
        return;
      }
      if (!event.shiftKey) return;
      // Physical key, so the shortcuts also work on a Russian or Uzbek layout.
      const letter = /^Key([A-Z])$/.exec(event.code)?.[1];
      const shortcut = shortcuts.find((candidate) => candidate.letter === letter);
      if (shortcut) {
        event.preventDefault();
        router.push(shortcut.href);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, shortcuts]);

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="btn btn-primary fixed left-3 top-3 z-[80] -translate-y-20 focus:translate-y-0">
        {t("common.skip")}
      </a>
      <aside className={cn("no-print sticky top-0 hidden h-dvh shrink-0 border-r border-line bg-canvas-2 lg:block", compact ? "w-[60px]" : "w-[232px]")}>
        <Sidebar compact={compact} name={workspaceName} />
      </aside>

      {menuOpen ? (
        <Drawer label={t("common.menu")} onClose={() => setMenu(null)}>
          <div className="h-full w-[276px] border-r border-line bg-canvas-2">
            <Sidebar name={workspaceName} onNavigate={() => setMenu(null)} />
          </div>
          <button type="button" className="flex flex-1 items-start p-3 text-white" onClick={() => setMenu(null)} aria-label={t("common.close")}>
            <X size={24} />
          </button>
        </Drawer>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-canvas px-3 sm:px-6">
          <button type="button" onClick={() => setMenu(pathname)} className="btn btn-ghost px-2.5 lg:hidden" aria-label={t("common.menu")}>
            <Menu size={ICON} />
          </button>
          <button type="button" onClick={toggleCompact} aria-pressed={compact} className="hidden rounded-control p-2 text-muted transition-colors hover:bg-surface-2 hover:text-ink lg:block" aria-label={t("common.toggleSidebar")}>
            <PanelLeft size={18} />
          </button>
          <Crumb />
          <button type="button" onClick={() => setPalette(true)} aria-label={t("common.search")} className="btn btn-ghost gap-2.5 px-2.5 text-muted sm:ml-auto sm:w-64 sm:min-w-32 sm:shrink">
            <Search size={ICON} />
            <span className="hidden flex-1 text-left sm:inline">{t("common.search")}</span>
            <span className="hidden sm:inline">
              <Kbd>Ctrl K</Kbd>
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-2 max-sm:ml-auto sm:ml-3">
            <Clock />
            <CreateMenu />
            {open.has("alerts") ? <AlarmIndicator /> : null}
            <Notifications />
            <UserMenu user={user} roleLabel={roleLabel} initialTheme={theme} statusPage={statusPage} />
          </div>
        </header>
        <main id="main" className="enter mx-auto w-full max-w-[1560px] flex-1 px-3 py-5 sm:px-6 sm:py-6">
          {children}
        </main>
      </div>

      {palette ? <Palette onClose={() => setPalette(false)} /> : null}
    </div>
  );
}

type AppShellProps = ShellProps & { locale: Locale; pulse: Pulse; open: SectionKey[]; can: Abilities };

export function AppShell({ locale, pulse, open, can, ...props }: AppShellProps) {
  return (
    <I18nProvider locale={locale} timeZone={props.user.timezone}>
      <ToastProvider>
        <ConsoleProvider open={open} hidden={props.user.preferences.hidden} can={can}>
          <PulseProvider initial={pulse}>
            <Frame {...props} />
          </PulseProvider>
        </ConsoleProvider>
      </ToastProvider>
    </I18nProvider>
  );
}
