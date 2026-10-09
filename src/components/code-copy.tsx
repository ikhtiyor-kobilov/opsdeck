"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * Enhances rendered markdown code blocks with a copy-to-clipboard button.
 * Progressive enhancement: works without JS, no hydration mismatch risk
 * because the button is injected after mount.
 */
export function CodeCopyEnhancer() {
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const blocks = Array.from(document.querySelectorAll<HTMLElement>(".md .md-code"));

    const listeners: Array<() => void> = [];

    blocks.forEach((block, index) => {
      if (block.dataset.copyBound === "true") return;
      block.dataset.copyBound = "true";

      const button = document.createElement("button");
      button.type = "button";
      button.className =
        "absolute bottom-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas-2/90 px-2.5 py-1.5 font-mono text-[10.5px] text-muted opacity-80 transition hover:border-accent/40 hover:text-accent focus-visible:opacity-100";
      button.textContent = "copy";

      const onClick = () => {
        const code = block.querySelector("pre code")?.textContent ?? "";
        void navigator.clipboard?.writeText(code).then(() => {
          button.textContent = "copied!";
          setCopied(String(index));
          setTimeout(() => {
            button.textContent = "copy";
            setCopied(null);
          }, 1600);
        });
      };
      button.addEventListener("click", onClick);
      block.appendChild(button);
      listeners.push(() => button.removeEventListener("click", onClick));
    });

    return () => listeners.forEach((off) => off());
  }, [copied]);

  return null;
}
