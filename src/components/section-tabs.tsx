"use client";

import Link from "next/link";
import { useConsole } from "@/components/console-context";
import { useI18n } from "@/components/i18n-provider";
import { sectionFamily, type SectionKey } from "@/lib/sections";

/** Sections that belong together stand side by side here instead of each taking a line in the menu. */
export function SectionTabs({ section }: { section: SectionKey }) {
  const { t } = useI18n();
  const { open } = useConsole();
  const family = sectionFamily(section).filter((key) => open.has(key));
  if (family.length < 2) return null;
  return (
    <nav aria-label={t(`nav.${family[0]!}`)} className="tabs no-print">
      {family.map((key) => (
        <Link key={key} href={`/${key}`} className="tab" aria-current={key === section ? "page" : undefined}>
          {t(`nav.${key}`)}
        </Link>
      ))}
    </nav>
  );
}
