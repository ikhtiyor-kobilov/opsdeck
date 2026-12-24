"use client";

import { useEffect } from "react";
import { useI18n } from "@/components/i18n-provider";
import { copyText } from "@/lib/client";

/** Puts a copy button on every code block of the rendered text above it. */
export function CodeCopy() {
  const { t } = useI18n();
  useEffect(() => {
    const buttons = Array.from(document.querySelectorAll<HTMLElement>(".md .md-code"), (block) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "md-copy no-print";
      button.textContent = t("common.copy");
      button.addEventListener("click", () => {
        void copyText(block.querySelector("pre code")?.textContent ?? "").then((ok) => {
          button.textContent = t(ok ? "common.copied" : "common.copyFailed");
          setTimeout(() => (button.textContent = t("common.copy")), 1600);
        });
      });
      block.append(button);
      return button;
    });
    return () => buttons.forEach((button) => button.remove());
  }, [t]);
  return null;
}
