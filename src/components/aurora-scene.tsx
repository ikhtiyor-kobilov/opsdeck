"use client";

import { useEffect, useRef, useState } from "react";
import type { Effects } from "@/lib/preferences";
import { cn } from "@/lib/utils";

/** Where the lower edge of the light stands and how strong it is: the sign-in page shows it, the overview only hints at it. */
const PLACES = { login: { edge: 0.7, light: 1, stars: true, widest: 1.7 }, hero: { edge: 0.9, light: 0.6, stars: false, widest: 3.4 } };

/**
 * The light on the sign-in page and above the overview. Pure decoration: the page
 * is complete without it, and the CSS glow under the canvas is what remains
 * wherever WebGL is missing, switched off or too slow. The parent must be isolated.
 */
export function AuroraScene({ variant, effects, className }: { variant: keyof typeof PLACES; effects: Effects; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useState<"day" | "night" | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const read = () => setTheme(root.dataset.theme === "day" ? "day" : "night");
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (effects !== "full" || !theme) return;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    const start = async () => {
      try {
        const { mountAurora } = await import("@/lib/scene/aurora");
        if (cancelled || !canvas.current) return;
        dispose = mountAurora(canvas.current, {
          theme,
          still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          ...PLACES[variant],
          onFailure: () => setReady(false),
        });
        setReady(true);
      } catch {
        /* no WebGL here: the CSS aurora is already on the page */
      }
    };
    // The page comes first; the picture waits until the browser has nothing better to do.
    const idle = window.requestIdleCallback ? window.requestIdleCallback(() => void start(), { timeout: 1200 }) : window.setTimeout(() => void start(), 200);
    return () => {
      cancelled = true;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      dispose?.();
      setReady(false);
    };
  }, [effects, theme, variant]);

  // A context belongs to one theme, so each theme gets a canvas of its own.
  return (
    <>
      <span aria-hidden className="aurora" />
      {effects === "full" ? <canvas key={theme ?? ""} ref={canvas} aria-hidden className={cn("scene", className)} data-ready={ready} /> : null}
    </>
  );
}
