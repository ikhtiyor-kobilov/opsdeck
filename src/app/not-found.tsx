import { AlertTriangle, RotateCcw } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="panel max-w-md p-8 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-amber-400/10 text-amber-300 ring-1 ring-amber-400/30">
          <AlertTriangle size={22} />
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight">Not found</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          That page, runbook, incident or service does not exist — it may have been deleted or you
          may not have access to it.
        </p>
        <Link href="/" className="btn btn-primary mt-6">
          <RotateCcw size={15} /> Back to mission control
        </Link>
      </div>
    </div>
  );
}
