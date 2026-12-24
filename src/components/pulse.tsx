"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Pulse } from "@/lib/ops/queries";

type PulseContextValue = { pulse: Pulse };

const PulseContext = createContext<PulseContextValue | null>(null);

const POLL_VISIBLE_MS = 10_000;
const POLL_HIDDEN_MS = 30_000;

/**
 * Keeps an unattended console live. One cheap request returns every counter
 * plus a change stamp; the page is only re-rendered when the stamp moves.
 */
export function PulseProvider({ initial, children }: { initial: Pulse; children: ReactNode }) {
  const router = useRouter();
  const [pulse, setPulse] = useState(initial);
  const stamp = useRef(initial.stamp);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const poll = async () => {
      try {
        const response = await fetch("/api/pulse", { cache: "no-store" });
        if (response.status === 401) {
          window.location.assign("/login");
          return;
        }
        if (response.ok) {
          const next = (await response.json()) as Pulse;
          if (stopped) return;
          setPulse(next);
          if (next.stamp !== stamp.current) {
            stamp.current = next.stamp;
            router.refresh();
          }
        }
      } catch {
        /* offline: keep the last known state and try again */
      }
      schedule();
    };
    const schedule = () => {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(poll, document.hidden ? POLL_HIDDEN_MS : POLL_VISIBLE_MS);
    };
    const onVisible = () => {
      if (!document.hidden) void poll();
    };
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);

  // On every poll, not on a new count only: opening another page writes its own title.
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = pulse.firing > 0 ? `(${pulse.firing}) ${base}` : base;
  }, [pulse]);

  const value = useMemo(() => ({ pulse }), [pulse]);
  return <PulseContext.Provider value={value}>{children}</PulseContext.Provider>;
}

export function usePulse() {
  const context = useContext(PulseContext);
  if (!context) throw new Error("usePulse must be used inside <PulseProvider>");
  return context;
}
