import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="no-print inline-flex items-center gap-2 text-[14px] text-muted hover:text-ink">
      <ArrowLeft size={15} /> {children}
    </Link>
  );
}
