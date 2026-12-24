"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Tabs of the control panel and of the personal settings. */
export function TabNav({ label, tabs }: { label: string; tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="tabs no-print">
      {tabs.map((tab, index) => (
        <Link key={tab.href} href={tab.href} aria-current={(index === 0 && pathname === tab.href) || (tab.href.split("/").length > 2 && pathname.startsWith(tab.href)) ? "page" : undefined} className="tab">
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
