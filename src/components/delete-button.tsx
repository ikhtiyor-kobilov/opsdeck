"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

export function DeleteButton({
  url,
  confirmText,
  label = "Delete",
  redirectTo,
  className,
  iconOnly,
}: {
  url: string;
  confirmText: string;
  label?: string;
  redirectTo?: string;
  className?: string;
  iconOnly?: boolean;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setPending(true);
    const result = await api<{ ok: boolean }>(url, { method: "DELETE" });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      setConfirming(false);
      return;
    }
    if (redirectTo) router.push(redirectTo);
    router.refresh();
  };

  if (confirming) {
    return (
      <span className={cn("flex items-center gap-1.5", className)}>
        <button onClick={remove} disabled={pending} className="btn btn-danger btn-sm">
          {pending ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
          Confirm
        </button>
        <button onClick={() => setConfirming(false)} className="btn btn-ghost btn-sm">
          Cancel
        </button>
      </span>
    );
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <button
        onClick={() => setConfirming(true)}
        title={confirmText}
        className={cn(iconOnly ? "btn btn-ghost btn-sm" : "btn btn-ghost btn-sm text-rose-300", className)}
      >
        <Trash2 size={13} />
        {!iconOnly ? label : null}
      </button>
      {error ? <span className="text-[10px] text-rose-300">{error}</span> : null}
    </span>
  );
}
