"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[opsdeckbook]", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="panel max-w-lg p-8 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-300 ring-1 ring-rose-500/30">
          <AlertTriangle size={22} />
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight">Something broke</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          The console hit an unexpected error. The incident has been logged to the container
          stdout — check <code className="font-mono text-accent">docker compose logs app</code>.
        </p>
        {error.digest ? (
          <p className="mt-3 font-mono text-[11px] text-faint">digest: {error.digest}</p>
        ) : null}
        <button onClick={reset} className="btn btn-primary mt-6">
          <RotateCw size={15} /> Try again
        </button>
      </div>
    </div>
  );
}
