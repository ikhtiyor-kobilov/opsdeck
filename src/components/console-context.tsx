"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { SectionKey } from "@/lib/sections";

export type Abilities = Record<"approve" | "admin" | "incident" | "note" | "task" | "document" | "sheet" | "runbook" | "change" | "deployment" | "monitor" | "asset", boolean>;

type ConsoleValue = {
  /** Sections open to this person's role. */
  open: ReadonlySet<SectionKey>;
  /** Of those, the ones they keep in their own menu. */
  shown: ReadonlySet<SectionKey>;
  can: Abilities;
};

const ConsoleContext = createContext<ConsoleValue | null>(null);

export function ConsoleProvider({ open, hidden, can, children }: { open: SectionKey[]; hidden: SectionKey[]; can: Abilities; children: ReactNode }) {
  const value = useMemo(() => ({ open: new Set(open), shown: new Set(open.filter((key) => !hidden.includes(key))), can }), [open, hidden, can]);
  return <ConsoleContext.Provider value={value}>{children}</ConsoleContext.Provider>;
}

export function useConsole() {
  const value = useContext(ConsoleContext);
  if (!value) throw new Error("useConsole must be used inside <ConsoleProvider>");
  return value;
}
