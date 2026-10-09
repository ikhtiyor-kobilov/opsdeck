"use client";

import { cn } from "@/lib/utils";

/**
 * OpsDeckBook brand mark.
 *
 * Concept: a hexagonal operations "core" viewed slightly in perspective — the
 * kind of node diagram engineers draw for a service mesh — with a single bold
 * diagnostic path cutting through it and a status light on the edge.
 *
 * Deliberately geometric and angular (ops aesthetic) rather than illustrative.
 */
export function Logo({
  size = 34,
  className,
  animated = true,
}: {
  size?: number;
  className?: string;
  animated?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 44 44"
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      aria-hidden
    >
      <defs>
        <linearGradient id="odb-core" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2dd4e8" />
          <stop offset="100%" stopColor="#7c5cf6" />
        </linearGradient>
        <linearGradient id="odb-blade" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#04202a" />
          <stop offset="100%" stopColor="#0b1636" />
        </linearGradient>
      </defs>

      {/* hexagonal plate */}
      <path
        d="M22 2.5 39.2 12.25v19.5L22 41.5 4.8 31.75v-19.5z"
        fill="url(#odb-core)"
      />

      {/* inner cut-out hexagon gives the mark a ring structure */}
      <path
        d="M22 8.4 33.6 15.1v13.4L22 35.2 10.4 28.5V15.1z"
        fill="#050810"
      />

      {/* diagnostic path: stepped trace through the core */}
      <path
        d="M11 22h4.6l2.6-6.4 3.6 12.2 2.9-7.3 1.7 3.3H33"
        fill="none"
        stroke="url(#odb-core)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* status light, top-right edge */}
      <circle cx="33.4" cy="11.2" r="3.1" fill="#34d399" />
      <circle cx="33.4" cy="11.2" r="3.1" fill="none" stroke="#050810" strokeWidth="1.1" />

      {animated ? (
        <circle cx="33.4" cy="11.2" r="3.1" fill="none" stroke="#34d399" strokeWidth="1.3">
          <animate attributeName="r" values="3.1;7.6;3.1" dur="2.8s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.9;0;0.9" dur="2.8s" repeatCount="indefinite" />
        </circle>
      ) : null}

      {/* blade accent, bottom-left edge — implies motion/rotation */}
      <path
        d="M6.2 28.6 14.9 33.6l-4.3 2.5-6.2-3.6z"
        fill="url(#odb-blade)"
        opacity="0.85"
      />
    </svg>
  );
}

/** Logo + wordmark. Used in the sidebar, login screen and status page. */
export function Brand({
  size = 34,
  showWordmark = true,
  subtitle,
  className,
}: {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <Logo size={size} />
      {showWordmark ? (
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold tracking-tight">
            OpsDeck<span className="text-accent">Book</span>
          </span>
          {subtitle ? <span className="label block">{subtitle}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
