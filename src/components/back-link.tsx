import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="no-print -mt-2.5 mb-1.5 inline-flex min-h-10 items-center gap-2 text-[14px] text-muted hover:text-ink">
      <ArrowLeft size={15} /> {children}
    </Link>
  );
}
