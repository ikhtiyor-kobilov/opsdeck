"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle, Loader2, PlayCircle, RotateCcw, Square, XCircle } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { api } from "@/lib/client";
import { cn, formatDateTime } from "@/lib/utils";
import type { RunStep } from "@/db/schema";

type RunState = {
  id: number;
  status: "running" | "completed" | "aborted";
  steps: RunStep[];
  startedAt: string | Date;
  startedByName?: string | null;
};

export function RunChecklist({
  run: initial,
  onFinished,
}: {
  run: RunState;
  onFinished?: () => void;
}) {
  const [run, setRun] = useState<RunState>(initial);
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const { t } = useI18n();
  const router = useRouter();

  const done = run.steps.filter((s) => s.done).length;
  const progress = run.steps.length ? Math.round((done / run.steps.length) * 100) : 0;

  const toggle = async (index: number) => {
    const next = !run.steps[index].done;
    setPendingIndex(index);
    setRun((r) => ({
      ...r,
      steps: r.steps.map((s, i) => (i === index ? { ...s, done: next } : s)),
    }));
    const result = await api<{ run: RunState }>(`/api/runs/${run.id}`, {
      method: "PATCH",
      body: { stepIndex: index, done: next },
    });
    setPendingIndex(null);
    if (result.ok) {
      setRun(result.data.run);
      router.refresh();
    } else {
      setRun(initial);
    }
  };

  const finish = async (status: "completed" | "aborted") => {
    const result = await api<{ run: RunState }>(`/api/runs/${run.id}`, {
      method: "PATCH",
      body: { status },
    });
    if (result.ok) {
      setRun(result.data.run);
      router.refresh();
      onFinished?.();
    }
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "flex size-8 items-center justify-center rounded-lg ring-1",
              run.status === "completed"
                ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
                : run.status === "aborted"
                  ? "bg-rose-500/15 text-rose-300 ring-rose-500/30"
                  : "bg-accent/15 text-accent ring-accent/30",
            )}
          >
            {run.status === "completed" ? (
              <CheckCircle2 size={15} />
            ) : run.status === "aborted" ? (
              <XCircle size={15} />
            ) : (
              <PlayCircle size={15} />
            )}
          </span>
          <div>
            <p className="text-[14px] font-semibold">
              {run.status === "running" ? t("rb.inProgress") : t("rb.runCompleted")}
            </p>
            <p className="font-mono text-[11px] text-faint">
              started {formatDateTime(run.startedAt)} UTC
              {run.startedByName ? ` · ${run.startedByName}` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-muted tabular-nums">
            {done}/{run.steps.length}
          </span>
          {run.status === "running" ? (
            <div className="flex gap-1.5">
              <button onClick={() => finish("completed")} className="btn btn-primary btn-sm">
                <CheckCircle2 size={14} /> {t("rb.complete")}
              </button>
              <button onClick={() => finish("aborted")} className="btn btn-ghost btn-sm">
                <Square size={13} /> {t("rb.abort")}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="h-1 w-full bg-surface-2">
        <div
          className="h-full bg-gradient-to-r from-cyan-400 to-sky-500 transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      <ul className="divide-y divide-line/60">
        {run.steps.map((step, index) => (
          <li key={`${index}-${step.text}`}>
            <button
              onClick={() => run.status === "running" && toggle(index)}
              disabled={run.status !== "running"}
              className={cn(
                "flex w-full items-start gap-3 px-5 py-3 text-left transition",
                run.status === "running" ? "hover:bg-white/[0.03]" : "cursor-default",
              )}
            >
              <span className="mt-0.5">
                {pendingIndex === index ? (
                  <Loader2 size={16} className="animate-spin text-accent" />
                ) : step.done ? (
                  <CheckCircle2 size={16} className="text-emerald-400" />
                ) : (
                  <Circle size={16} className="text-faint" />
                )}
              </span>
              <span
                className={cn(
                  "text-[13.5px] leading-relaxed",
                  step.done ? "text-faint line-through" : "text-ink",
                )}
              >
                <span className="mr-2 font-mono text-[11px] text-faint">
                  {String(index + 1).padStart(2, "0")}
                </span>
                {step.text}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RunLauncher({
  runbookId,
  incidentId,
  stepCount,
  label = "rb.startRun",
}: {
  runbookId: number;
  incidentId?: number | null;
  stepCount: number;
  label?: string;
}) {
  const [run, setRun] = useState<RunState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();
  const router = useRouter();

  const start = async () => {
    setLoading(true);
    setError(null);
    const result = await api<{ run: RunState }>("/api/runs", {
      method: "POST",
      body: { runbookId, incidentId: incidentId ?? null },
    });
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setRun(result.data.run);
    router.refresh();
  };

  if (run) return <RunChecklist run={run} onFinished={() => setRun(null)} />;

  return (
    <div className="space-y-2">
      <button onClick={start} disabled={loading || stepCount === 0} className="btn btn-primary w-full">
        {loading ? <Loader2 size={15} className="animate-spin" /> : <PlayCircle size={15} />}
        {t(label)}
        {stepCount > 0 ? <span className="font-mono text-[11px] opacity-70">{stepCount} {t("rb.steps")}</span> : null}
      </button>
      {stepCount === 0 ? (
        <p className="text-[11px] text-faint">
          Add <code className="font-mono text-accent">- [ ] step</code> lines to this runbook to enable guided runs.
        </p>
      ) : null}
      {error ? <p className="text-[11px] text-rose-300">{error}</p> : null}
    </div>
  );
}
