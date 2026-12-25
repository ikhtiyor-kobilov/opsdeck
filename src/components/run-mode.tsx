"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Play } from "lucide-react";
import { ActionButton, ErrorNote, useAction, useToast } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Time } from "@/components/time";
import { Panel, PanelHeader } from "@/components/ui";
import type { RunStep } from "@/db/schema";
import { api } from "@/lib/client";
import { stepHtml } from "@/lib/markdown";
import { cn } from "@/lib/utils";

type RunState = { id: number; status: "running" | "completed" | "aborted"; steps: RunStep[]; startedAt: string | Date; startedByName?: string | null };

/** A runbook being executed. Steps are written as they are ticked, so a colleague can take over mid-way. */
export function RunChecklist({ run, title, editable }: { run: RunState; title?: string; editable: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = run.steps.filter((step) => step.done).length;
  const live = run.status === "running" && editable;
  const next = run.steps.findIndex((step) => !step.done);

  const toggle = async (index: number) => {
    setBusy(index);
    setError(null);
    const result = await api<{ run: RunState }>(`/api/runs/${run.id}`, { method: "PATCH", body: { stepIndex: index, done: !run.steps[index]!.done } });
    if (!result.ok) setError(result.error);
    else if (result.data.run.status === "completed") toast(t("rb.runCompleted"));
    router.refresh();
    setBusy(null);
  };

  return (
    <Panel as="section" className="overflow-hidden">
      <PanelHeader
        title={title ?? t(run.status === "running" ? "rb.inProgress" : run.status === "completed" ? "rb.runCompleted" : "rb.runAborted")}
        subtitle={
          <>
            {run.startedByName ? `${run.startedByName}, ` : ""}
            <Time value={run.startedAt} />
          </>
        }
        action={
          <>
            <span className="figure text-[16px]">
              {done}/{run.steps.length}
            </span>
            {live ? (
              <ActionButton url={`/api/runs/${run.id}`} method="PATCH" body={{ status: "aborted" }} confirm={t("rb.abortAsk")}>
                {t("rb.abort")}
              </ActionButton>
            ) : null}
          </>
        }
      />
      <div className="h-1.5 bg-surface-2">
        <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${run.steps.length ? (done / run.steps.length) * 100 : 0}%` }} />
      </div>
      <ErrorNote className="m-3">{error}</ErrorNote>
      <ol className="divide-y divide-line">
        {run.steps.map((step, index) => (
          <li key={index}>
            <button type="button" role="checkbox" aria-checked={step.done} onClick={() => void toggle(index)} disabled={!live || busy !== null} className={cn("flex w-full items-start gap-3 px-4 py-3 text-left", live && "hover:bg-surface-2", live && index === next && "bg-solar/14")}>
              <span className={cn("mt-px flex size-[22px] shrink-0 items-center justify-center rounded-tag border-2", step.done ? "border-safe bg-safe text-white" : "border-line-strong")}>
                {busy === index ? <Loader2 size={14} className="animate-spin" /> : step.done ? <Check size={15} strokeWidth={3} /> : null}
              </span>
              <span className={cn("md-step min-w-0 flex-1 text-[14px]", step.done && "text-muted")} dangerouslySetInnerHTML={{ __html: stepHtml(step.text) }} />
              {step.doneAt ? (
                <span className="flex shrink-0 flex-col items-end text-[13px] text-muted">
                  <Time value={step.doneAt} style="time" className="figure" />
                  {step.doneBy ? <span className="max-w-[14ch] truncate">{step.doneBy}</span> : null}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function RunLauncher({ runbookId, incidentId, label }: { runbookId: number; incidentId?: number | null; label?: string }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  return (
    <div className="space-y-2">
      <button type="button" onClick={() => void run("/api/runs", { method: "POST", body: { runbookId, incidentId: incidentId ?? null } }, { toast: t("rb.runStarted") })} disabled={pending} className="btn btn-primary w-full">
        {pending ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
        {label ?? t("rb.startRun")}
      </button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
