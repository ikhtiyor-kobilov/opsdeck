"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Server, ShieldCheck } from "lucide-react";
import { api } from "@/lib/client";
import { SERVICE_STATUS, cn } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";

const STATUSES = Object.keys(SERVICE_STATUS) as (keyof typeof SERVICE_STATUS)[];

function useT(){ const {t}=useI18n(); return t }

export function ServiceStatusControl({
  serviceId,
  current,
  compact,
}: {
  serviceId: number;
  current: keyof typeof SERVICE_STATUS;
  compact?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [value, setValue] = useState(current);
  const [pending, setPending] = useState(false);

  const update = async (status: keyof typeof SERVICE_STATUS) => {
    setPending(true);
    setValue(status);
    await api(`/api/services/${serviceId}`, { method: "PATCH", body: { status } });
    setPending(false);
    router.refresh();
  };

  return (
    <div className={cn("flex flex-wrap gap-1.5", compact && "gap-1")}>
      {STATUSES.map((status) => (
        <button
          key={status}
          disabled={pending}
          onClick={() => update(status)}
          className={cn(
            "chip ring-1 transition",
            value === status
              ? "bg-accent/15 text-accent ring-accent/30"
              : "bg-surface-2 text-faint ring-line hover:text-muted",
          )}
          title={SERVICE_STATUS[status].label}
        >
          {pending ? (
            <Loader2 size={10} className="animate-spin" />
          ) : (
            <span className={cn("size-1.5 rounded-full", SERVICE_STATUS[status].dot)} />
          )}
          {t(`svc.${status}`)}
        </button>
      ))}
    </div>
  );
}

export function ServiceCreateForm() {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    description: "",
    tier: "medium" as "critical" | "high" | "medium" | "low",
    ownerTeam: "",
    onCallChannel: "",
    repoUrl: "",
    dashboardUrl: "",
    logsUrl: "",
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await api<{ service: { slug: string } }>("/api/services", {
      method: "POST",
      body: { ...form, ownerTeam: form.ownerTeam || null, onCallChannel: form.onCallChannel || null },
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen(false);
    setForm({ ...form, name: "", description: "" });
    router.push(`/services/${result.data.service.slug}`);
    router.refresh();
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="btn btn-primary">
        <Plus size={15} /> {t("svcs.register")}
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="panel w-full space-y-4 p-5 animate-pop">
      <div className="flex items-center gap-2">
        <Server size={15} className="text-accent" />
        <p className="text-[14px] font-semibold">{t("svcs.registerTitle")}</p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="btn btn-ghost btn-sm ml-auto"
        >
          Cancel
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="label mb-2 block">{t("svcs.field.name")}</span>
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="input"
            placeholder="payments-core"
          />
        </label>
        <label>
          <span className="label mb-2 block">{t("svcs.field.tier")}</span>
          <select
            value={form.tier}
            onChange={(e) => setForm({ ...form, tier: e.target.value as typeof form.tier })}
            className="input"
          >
            <option value="critical">Tier 1 · Critical</option>
            <option value="high">Tier 2 · High</option>
            <option value="medium">Tier 3 · Medium</option>
            <option value="low">Tier 4 · Low</option>
          </select>
        </label>
        <label className="sm:col-span-2">
          <span className="label mb-2 block">{t("svcs.field.description")}</span>
          <input
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="input"
            placeholder="What this service owns"
          />
        </label>
        <label>
          <span className="label mb-2 block">{t("svcs.field.team")}</span>
          <input
            value={form.ownerTeam}
            onChange={(e) => setForm({ ...form, ownerTeam: e.target.value })}
            className="input"
            placeholder="Platform SRE"
          />
        </label>
        <label>
          <span className="label mb-2 block">{t("svcs.field.channel")}</span>
          <input
            value={form.onCallChannel}
            onChange={(e) => setForm({ ...form, onCallChannel: e.target.value })}
            className="input"
            placeholder="#oncall-payments"
          />
        </label>
        <label>
          <span className="label mb-2 block">{t("svcs.field.repo")}</span>
          <input
            type="url"
            value={form.repoUrl}
            onChange={(e) => setForm({ ...form, repoUrl: e.target.value })}
            className="input"
            placeholder="https://git.company.io/team/service"
          />
        </label>
        <label>
          <span className="label mb-2 block">{t("svcs.field.dashboard")}</span>
          <input
            type="url"
            value={form.dashboardUrl}
            onChange={(e) => setForm({ ...form, dashboardUrl: e.target.value })}
            className="input"
            placeholder="https://grafana.company.io/d/…"
          />
        </label>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
        {t("common.save")}
      </button>
    </form>
  );
}
