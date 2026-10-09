"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useOnScreen, usePrefersReducedMotion } from "@/components/hooks";

/** Animated number that counts up when it enters the viewport. */
export function CountUp({
  value,
  duration = 900,
  suffix = "",
  decimals = 0,
  className,
}: {
  value: number;
  duration?: number;
  suffix?: string;
  decimals?: number;
  className?: string;
}) {
  const { ref, visible } = useOnScreen<HTMLSpanElement>();
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState(reduced ? value : 0);

  useEffect(() => {
    if (!visible || reduced) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- snaps to final value when animation is skipped
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const from = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (value - from) * eased);
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible, value, duration, reduced]);

  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
}

/** Panel with a cursor-following spotlight and animated gradient border. */
export function SpotlightPanel({
  children,
  className,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article" | "li";
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  const onMove = (event: React.PointerEvent<HTMLElement>) => {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    node.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    node.style.setProperty("--my", `${event.clientY - rect.top}px`);
  };

  return (
    <Tag
      ref={ref as never}
      onPointerMove={onMove}
      className={cn("spotlight panel relative overflow-hidden", className)}
    >
      {children}
    </Tag>
  );
}

/** Reveals children with a fade/slide once they scroll into view. */
export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const { ref, visible } = useOnScreen<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className={cn("transition-all duration-700 ease-out will-change-transform", className)}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? "translate3d(0,0,0)" : "translate3d(0,18px,0)",
        transitionDelay: `${delay}ms`,
      }}
    >
      {children}
    </div>
  );
}

/** Button that leans toward the cursor — subtle Awwwards-style affordance. */
export function MagneticButton({
  children,
  className,
  href,
  onClick,
  type = "button",
  disabled,
}: {
  children: ReactNode;
  className?: string;
  href?: string;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const onMove = (event: React.PointerEvent<HTMLElement>) => {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const x = (event.clientX - rect.left - rect.width / 2) / (rect.width / 2);
    const y = (event.clientY - rect.top - rect.height / 2) / (rect.height / 2);
    setOffset({ x: x * 5, y: y * 4 });
  };

  const shared = {
    ref: ref as never,
    onPointerMove: onMove,
    onPointerLeave: () => setOffset({ x: 0, y: 0 }),
    style: { transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` },
    className,
    onClick,
    disabled,
    type,
  } as const;

  if (href) {
    return (
      <a href={href} {...shared} className={className}>
        {children}
      </a>
    );
  }
  return (
    <button {...shared} className={className}>
      {children}
    </button>
  );
}

/** Continuous shimmering text used for hero headings. */
export function GradientText({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("gradient-text", className)}>{children}</span>;
}

/** Animated progress ring for stat cards. */
export function ProgressRing({
  value,
  label,
  size = 62,
}: {
  value: number;
  label?: string;
  size?: number;
}) {
  const radius = size / 2 - 5;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.15"
          strokeWidth="4"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (clamped / 100) * circumference}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1)" }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono text-[11px]">
        {label ?? `${Math.round(clamped)}%`}
      </span>
    </div>
  );
}
