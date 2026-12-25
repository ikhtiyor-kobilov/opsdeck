"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { api } from "@/lib/client";
import { formatInZone, localInputToIso, toLocalInput } from "@/lib/time";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- toasts */

type Toast = { id: number; text: string };
const ToastContext = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);
  const show = useCallback((text: string) => {
    counter.current += 1;
    const id = counter.current;
    setToasts((list) => [...list.slice(-2), { id, text }]);
    setTimeout(() => setToasts((list) => list.filter((toast) => toast.id !== id)), 3500);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-[70] flex flex-col items-center gap-2 px-4">
        {toasts.map((toast) => (
          <p key={toast.id} className="animate-pop rounded-control border border-code-line bg-code px-4 py-3 text-[14px] font-medium text-code-ink shadow-lg">
            {toast.text}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* --------------------------------------------------------------- actions */

/**
 * One request triggered by a person: tracks progress, keeps the error to show
 * next to the control, and refreshes the server-rendered page on success.
 */
export function useAction() {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    async <T = unknown,>(url: string, options: { method?: string; body?: unknown }, done?: { toast?: string; then?: (data: T) => void }): Promise<boolean> => {
      setPending(true);
      setError(null);
      const result = await api<T>(url, options);
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      if (done?.toast) toast(done.toast);
      done?.then?.(result.data);
      router.refresh();
      return true;
    },
    [router, toast],
  );
  return { run, pending, error, setError };
}

export function ErrorNote({ children, className }: { children: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className={cn("rounded-control border border-fire/50 bg-fire/12 px-3 py-2 text-[13px] text-danger", className)}>
      {children}
    </p>
  );
}

/** A button that runs one request, with an optional inline "are you sure" step. */
export function ActionButton({
  url,
  method = "POST",
  body,
  confirm,
  toast,
  then,
  className = "btn btn-ghost btn-sm",
  children,
  title,
  goTo,
}: {
  url: string;
  method?: string;
  body?: unknown;
  confirm?: string;
  toast?: string;
  then?: () => void;
  className?: string;
  children: ReactNode;
  title?: string;
  /** Where to go once it worked, for buttons on server-rendered pages. */
  goTo?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState(false);
  const go = async () => {
    await run(url, { method, body }, { toast, then: () => (goTo ? router.push(goTo) : then?.()) });
    setAsking(false);
  };
  if (asking) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="text-[13px]">{confirm}</span>
        <button type="button" autoFocus onClick={go} disabled={pending} className="btn btn-danger btn-sm">
          {pending ? <Loader2 size={14} className="animate-spin" /> : null}
          {t("common.yes")}
        </button>
        <button type="button" onClick={() => setAsking(false)} className="btn btn-ghost btn-sm">
          {t("common.cancel")}
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" title={title} aria-label={title} onClick={() => (confirm ? setAsking(true) : void go())} disabled={pending} className={className}>
        {pending ? <Loader2 size={14} className="animate-spin" /> : null}
        {children}
      </button>
      {error ? <span role="alert" className="max-w-64 text-right text-[13px] text-danger">{error}</span> : null}
    </span>
  );
}

/* ---------------------------------------------------------------- fields */

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="label mb-1.5 block">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[13px] text-muted">{hint}</span> : null}
    </label>
  );
}

export function CheckField({ label, hint, checked, onChange, disabled }: { label: ReactNode; hint?: ReactNode; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className={cn("flex items-start gap-3", disabled ? "opacity-70" : "cursor-pointer")}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 size-[18px]" />
      <span>
        <span className="block text-[14px] font-medium">{label}</span>
        {hint ? <span className="block text-[13px] text-muted">{hint}</span> : null}
      </span>
    </label>
  );
}

export type Option = { value: string | number; label: string };

/** A select whose empty choice means "none"; values come back as numbers or null. */
export function IdSelect({ value, onChange, options, empty, required, className, label }: { value: number | null | undefined; onChange: (value: number | null) => void; options: Option[]; empty?: string; required?: boolean; className?: string; /** For a select that stands outside a <Field>. */ label?: string }) {
  return (
    <select aria-label={label} className={cn("input", className)} value={value ?? ""} required={required} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">{empty ?? "–"}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/** Date and time in the user's zone, exchanged with the rest of the app as an ISO instant. */
export function DateTimeInput({ value, onChange, required }: { value: string | null; onChange: (iso: string | null) => void; required?: boolean }) {
  const { timeZone, locale } = useI18n();
  const twelveHour = useSyncExternalStore(subscribeNever, browserUses12Hours, () => false);
  return (
    <>
      <input type="datetime-local" className="input" required={required} value={toLocalInput(value, timeZone)} onChange={(event) => onChange(event.target.value ? localInputToIso(event.target.value, timeZone) : null)} />
      {twelveHour && value ? <span className="figure mt-1 block text-[13px] text-muted">{formatInZone(value, timeZone, "datetime", locale)}</span> : null}
    </>
  );
}

/*
 * The native control follows the language of the browser. Where that means
 * AM and PM, the chosen moment is repeated the way the rest of the console shows it.
 */
const subscribeNever = () => () => {};
const browserUses12Hours = () => new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 === true;

/* ----------------------------------------------------------------- sheet */

/** Side sheet on the native <dialog>, so focus trapping and Escape come from the browser. */
export function Sheet({ open, onClose, title, wide, children }: { open: boolean; onClose: () => void; title: ReactNode; wide?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // The browser starts at the close button. With a keyboard the first field is the better place;
      // on a touch screen that would only throw the keyboard over half of the form.
      if (!dialog.contains(document.activeElement?.closest("form") ?? null) && matchMedia("(pointer: fine)").matches) dialog.querySelector<HTMLElement>("form input:not([type=hidden]), form select, form textarea")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      data-wide={wide}
      aria-labelledby={titleId}
      onClose={onClose}
      onMouseDown={(event) => {
        // The dialog element itself is only hit on its backdrop.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {open ? (
        <>
          <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
            <h2 id={titleId} className="text-[16px]">
              {title}
            </h2>
            <button type="button" onClick={onClose} className="btn btn-ghost btn-sm px-2" aria-label={t("common.close")}>
              <X size={17} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </>
      ) : null}
    </dialog>
  );
}

/** Body and footer of a form inside a sheet; the submit button stays in reach. */
export function SheetForm({ onSubmit, pending, error, submit, extra, children }: { onSubmit: () => void; pending: boolean; error: string | null; submit: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <form
      className="flex min-h-full flex-col"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex-1 space-y-4 p-5">{children}</div>
      <div className="sticky bottom-0 space-y-2.5 border-t border-line bg-surface px-5 py-3.5">
        <ErrorNote>{error}</ErrorNote>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={pending} className="btn btn-primary">
            {pending ? <Loader2 size={15} className="animate-spin" /> : null}
            {submit}
          </button>
          {extra ? <div className="ml-auto">{extra}</div> : null}
        </div>
      </div>
    </form>
  );
}
