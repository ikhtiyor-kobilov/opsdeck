import { cn } from "@/lib/utils";

/** The mark is a runbook being run: a prompt on the left, three steps on the right. */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={cn("shrink-0 rounded-control bg-primary text-white", className)} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="square" aria-hidden>
      <path d="M8.5 11l5 5-5 5M18.5 10.5h5.5M18.5 16h5.5M18.5 21.5h3" />
    </svg>
  );
}

export function Brand({ size = 32, showWordmark = true, name, className }: { size?: number; showWordmark?: boolean; name?: string; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Logo size={size} />
      {showWordmark ? (
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold leading-none tracking-[-0.02em]">
            OpsDeckBook
          </span>
          {name ? <span className="mt-1.5 block truncate text-[12px] leading-none text-muted">{name}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
