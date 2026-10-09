"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Siren } from "lucide-react";
import { api } from "@/lib/client";
import { cn, SEVERITY, SEVERITY_ORDER } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";

function useT(){ const {t}=useI18n(); return t }

export function IncidentForm({
  services,
  runbooks,
  commanders,
  currentUserId,
}: {
  services: { id: number; name: string }[];
  runbooks: { id: number; title: string }[];
  commanders: { id: number; name: string }[];
  currentUserId: number;
}) {
  const t = useT();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState<"sev1" | "sev2" | "sev3" | "sev4">("sev2");
  const [serviceId, setServiceId] = useState<string>(services[0] ? String(services[0].id) : "");
  const [runbookId, setRunbookId] = useState<string>("");
  const [commanderId, setCommanderId] = useState<string>(String(currentUserId));
  const [summary, setSummary] = useState("");
  const [impact, setImpact] = useState("");
  const [detectedAt, setDetectedAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await api<{ incident: { id: number } }>("/api/incidents", {
      method: "POST",
      body: {
        title,
        severity,
        status: "open",
        serviceId: serviceId ? Number(serviceId) : null,
        runbookId: runbookId ? Number(runbookId) : null,
        commanderId: commanderId ? Number(commanderId) : null,
        summary: summary || null,
        impact: impact || null,
        detectedAt: detectedAt ? new Date(detectedAt).toISOString() : undefined,
      },
    });
    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }
    router.push(`/incidents/${result.data.incident.id}`);
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="panel p-5">
          <label className="block">
            <span className="label mb-2 block">{t("inc.whatHappening")}</span>
            <input
              required
              minLength={6}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input"
              placeholder="Elevated card decline rate on EU issuer rail"
            />
          </label>

          <div className="mt-5">
            <span className="label mb-2 block">{t("common.severity")}</span>
            <div className="grid gap-2 sm:grid-cols-4">
              {SEVERITY_ORDER.map((key) => {
                const meta = SEVERITY[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSeverity(key)}
                    className={cn(
                      "rounded-xl border px-3 py-3 text-left transition",
                      severity === key
                        ? "border-accent/50 bg-accent/10"
                        : "border-line hover:border-line-strong",
                    )}
                  >
                    <span className={cn("chip ring-1", meta.className)}>
                      <span className={cn("size-1.5 rounded-full", meta.dot)} />
                      {meta.label}
                    </span>
                    <span className="mt-2 block text-[11px] text-faint">{t(`sev.${key}.title`)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label>
              <span className="label mb-2 block">{t("inc.summary")}</span>
              <textarea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="input min-h-[92px] resize-y"
                placeholder={t("inc.summaryHint")}
              />
            </label>
            <label>
              <span className="label mb-2 block">{t("inc.impact")}</span>
              <textarea
                value={impact}
                onChange={(e) => setImpact(e.target.value)}
                className="input min-h-[92px] resize-y"
                placeholder={t("inc.impactHint")}
              />
            </label>
          </div>
        </div>
      </div>

      <aside className="space-y-4">
        <div className="panel space-y-4 p-5">
          <p className="label">{t("inc.responseSetup")}</p>
          <label className="block">
            <span className="label mb-2 block">{t("inc.affectedService")}</span>
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="input"
            >
              <option value="">{t("inc.unknownService")}</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label mb-2 block">{t("inc.commander")}</span>
            <select
              value={commanderId}
              onChange={(e) => setCommanderId(e.target.value)}
              className="input"
            >
              {commanders.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label mb-2 block">{t("inc.attachRunbook")}</span>
            <select
              value={runbookId}
              onChange={(e) => setRunbookId(e.target.value)}
              className="input"
            >
              <option value="">{t("inc.noneRunbook")}</option>
              {runbooks.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label mb-2 block">{t("inc.detectedAt")}</span>
            <input
              type="datetime-local"
              value={detectedAt}
              onChange={(e) => setDetectedAt(e.target.value)}
              className="input"
            />
          </label>
        </div>

        {error ? (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={pending} className="btn btn-primary w-full">
          {pending ? <Loader2 size={15} className="animate-spin" /> : <Siren size={15} />}
          {t("inc.declare")}
        </button>
        <p className="text-[11px] leading-relaxed text-faint">
          Declaring an incident notifies the audit trail immediately and starts the MTTA clock.
        </p>
      </aside>
    </form>
  );
}
