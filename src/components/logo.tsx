import { cn } from "@/lib/utils";

/** A falcon whose three feathers are the steps of a runbook. The eye is a hole, so the tile shows through. Keep in step with public/icon.svg. */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={cn("shrink-0 rounded-control bg-primary text-white", className)} fill="currentColor" fillRule="evenodd" aria-hidden>
      <path d="M3 6.5H16.5C22.7 6.5 26.9 10.2 28.5 17L25.1 15.3C23.6 14.6 22.1 14.6 20.6 15.1L17.5 27 13.9 21.8H10.9L8.9 17.6H13.4V16.2H8L6 12H12.4V10.6H5ZM16.8 9.9L21.8 11.5 20.9 13C18.9 13.2 17.2 12.1 16.8 9.9Z" />
    </svg>
  );
}

export function Brand({ size = 32, showWordmark = true, name, className }: { size?: number; showWordmark?: boolean; name?: string; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Logo size={size} />
      {showWordmark ? (
        <span className="min-w-0">
          <span className="block font-display text-[14px] font-semibold leading-none tracking-[-0.02em]">OpsCraft</span>
          {name ? <span className="mt-1.5 block truncate text-[12px] leading-none text-muted">{name}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
