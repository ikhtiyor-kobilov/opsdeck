import type { RoleKey } from "@/lib/rbac";

/**
 * The parts of the console an administrator can switch on and off. Everything
 * that depends on it reads this one list: the menu, the page guards, the API
 * and the bot. Switching a section off hides it, it never deletes anything.
 */
export const SECTION_GROUPS = {
  work: ["tasks", "notes", "reminders"],
  knowledge: ["runbooks", "documents", "sheets", "files"],
  operations: ["services", "incidents", "alerts", "changes", "reports"],
} as const;

export type SectionGroup = keyof typeof SECTION_GROUPS;
export type SectionKey = (typeof SECTION_GROUPS)[SectionGroup][number];

export const SECTION_KEYS = Object.values(SECTION_GROUPS).flat() as SectionKey[];
export const SECTION_ROLES = ["admin", "editor", "operator", "viewer"] as const satisfies readonly RoleKey[];

/** Who sees a section. No roles means it is switched off for everybody. */
export type SectionAccess = Record<SectionKey, RoleKey[]>;

export const DEFAULT_SECTIONS = Object.fromEntries(SECTION_KEYS.map((key) => [key, [...SECTION_ROLES]])) as SectionAccess;

/** Stored settings may predate a section or name one that is gone. */
export function readSections(stored: unknown): SectionAccess {
  const known = (stored ?? {}) as Partial<Record<string, unknown>>;
  return Object.fromEntries(
    SECTION_KEYS.map((key) => {
      const roles = known[key];
      return [key, Array.isArray(roles) ? SECTION_ROLES.filter((role) => roles.includes(role)) : DEFAULT_SECTIONS[key]];
    }),
  ) as SectionAccess;
}

export function openSections(access: SectionAccess, role: string): SectionKey[] {
  return SECTION_KEYS.filter((key) => access[key].includes(role as RoleKey));
}

const API_SECTIONS: Record<string, SectionKey> = {
  tasks: "tasks",
  notes: "notes",
  reminders: "reminders",
  runbooks: "runbooks",
  runs: "runbooks",
  documents: "documents",
  sheets: "sheets",
  services: "services",
  incidents: "incidents",
  alerts: "alerts",
  changes: "changes",
};

/** As the router reads it: "%69ncidents" and "incidents" are the same address. */
function decodeSegment(segment = ""): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return "";
  }
}

/**
 * The section an API path belongs to. `/api/files` is not listed: pictures in
 * notes and documents have to load even where the Files section is off.
 */
export function sectionOfApi(pathname: string): SectionKey | null {
  const [, api, first, second] = pathname.split("/").map(decodeSegment);
  if (api !== "api" || !first) return null;
  const name = first === "export" ? (second ?? "") : first;
  return Object.hasOwn(API_SECTIONS, name) ? API_SECTIONS[name]! : null;
}
