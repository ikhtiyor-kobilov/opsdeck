"use client";

import { useEffect } from "react";
import { useI18n } from "@/components/i18n-provider";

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
        void navigator.clipboard?.writeText(block.querySelector("pre code")?.textContent ?? "").then(() => {
          button.textContent = t("common.copied");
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
