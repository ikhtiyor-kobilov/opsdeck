"use client";

import { useRouter } from "next/navigation";
import { ActionButton, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";

/** What can be done with one alert right now. `compact` leaves only the acknowledge button. */
export function AlertActions({ id, status, incidentId, canIncident, compact }: { id: number; status: string; incidentId?: number | null; canIncident?: boolean; compact?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const url = `/api/alerts/${id}`;
  const live = status !== "resolved";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "firing" ? (
        <ActionButton url={url} method="PATCH" body={{ action: "ack" }} toast={t("al.ackDone")} className="btn btn-ghost btn-sm">
          {t("al.ack")}
        </ActionButton>
      ) : null}
      {!compact && status === "firing" ? (
        <ActionButton url={url} method="PATCH" body={{ action: "escalate" }} toast={t("al.escalateDone")}>
          {t("al.escalate")}
        </ActionButton>
      ) : null}
      {!compact && live && canIncident && !incidentId ? (
        <button type="button" disabled={pending} onClick={() => void run<{ incidentId: number }>(url, { method: "PATCH", body: { action: "incident" } }, { then: (data) => router.push(`/incidents/${data.incidentId}`) })} className="btn btn-ghost btn-sm">
          {t("al.toIncident")}
        </button>
      ) : null}
      {!compact && live ? (
        <ActionButton url={url} method="PATCH" body={{ action: "resolve" }} toast={t("al.resolveDone")} confirm={t("al.resolveConfirm")}>
          {t("al.resolve")}
        </ActionButton>
      ) : null}
      {error ? <span className="text-[13px] text-danger">{error}</span> : null}
    </div>
  );
}
