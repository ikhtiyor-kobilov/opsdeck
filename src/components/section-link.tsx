"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useConsole } from "@/components/console-context";
import type { SectionKey } from "@/lib/sections";

/** A mention of a record in another section: a link where that section is open, plain text where it is not. */
export function SectionLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const { open } = useConsole();
  const section = href.split(/[/?]/)[1] as SectionKey;
  return open.has(section) ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <span>{children}</span>
  );
}
