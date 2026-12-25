"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Closes a popover on Escape, on a press outside it, and when focus leaves it. */
export function useDismiss(onClose: () => void, active: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!active) return;
    const outside = (target: EventTarget | null) => ref.current !== null && target instanceof Node && !ref.current.contains(target);
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event.target)) onClose();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (outside(event.relatedTarget)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      // The focused item disappears with the popover; the button that opened it comes first in the wrapper.
      ref.current?.querySelector<HTMLElement>("button")?.focus();
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusout", onFocusOut, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("focusout", onFocusOut, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [active, onClose]);
  return ref;
}

/** A form that opens from its button or from `?new=1` in the address, which is how the menu and the palette reach it. */
export function useNewForm() {
  const router = useRouter();
  const pathname = usePathname();
  const asked = useSearchParams().has("new");
  const [pressed, setPressed] = useState(false);
  return {
    open: pressed || asked,
    show: () => setPressed(true),
    close: () => {
      setPressed(false);
      // Reloading the page must not open the form again.
      if (asked) router.replace(pathname, { scroll: false });
    },
  };
}
