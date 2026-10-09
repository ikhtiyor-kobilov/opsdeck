"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plug, Send, Webhook as WebhookIcon } from "lucide-react";
import { api } from "@/lib/client";
import { cn, formatDateTime, relativeTime } from "@/lib/utils";

const EVENTS = [
  { value: "incident.created", label: "Incident declared" },
  { value: "incident.status_changed", label: "Incident status changed" },
  { value: "incident.resolved", label: "Incident resolved" },
  { value: "runbook.published", label: "Runbook published" },
] as const;

export function WebhookManager({
  hooks,
}: {
  hooks: Array<{
    id: number;
    name: string;
    url: string;
    events: string[];
    active: boolean;
    lastStatus: number | null;
    lastError: string | null;
    lastDeliveryAt: string | Date | null;
  }>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: "",
    url: "",
    secret: "",
    events: ["incident.created", "incident.resolved"] as string[],
    active: true,
  });

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await api("/api/webhooks", {
      method: "POST",
      body: { ...form, secret: form.secret || undefined },
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setForm({ ...form, name: "", url: "", secret: "" });
    setOpen(false);
    router.refresh();
  };

  const toggle = async (id: number, active: boolean) => {
    await api("/api/webhooks", { method: "PUT", body: { id, active: !active } });
    router.refresh();
  };

  const test = async (id: number) => {
    setTesting(id);
    await api(`/api/webhooks/${id}`, { method: "POST" });
    setTesting(null);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {hooks.length === 0 ? (
        <div className="panel px-5 py-8 text-center">
          <span className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-surface-2 text-faint ring-1 ring-line">
            <WebhookIcon size={20} />
          </span>
          <p className="mt-3 text-[13.5px] font-semibold">No webhooks registered</p>
          <p className="mx-auto mt-1 max-w-md text-[12px] text-faint">
            Send incident events to Slack, PagerDuty, Mattermost or your own automation. Payloads are
            signed with HMAC-SHA256.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {hooks.map((hook) => (
            <li key={hook.id} className="panel p-5 animate-fade-up">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-[14px] font-semibold">
                    {hook.name}
                    <span
                      className={cn(
                        "chip ring-1",
                        hook.active
                          ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
                          : "bg-slate-500/15 text-slate-400 ring-slate-500/30",
                      )}
                    >
                      {hook.active ? "active" : "paused"}
                    </span>
                  </p>
                  <p className="mt-1 truncate font-mono text-[11.5px] text-faint">{hook.url}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button onClick={() => test(hook.id)} disabled={testing === hook.id} className="btn btn-ghost btn-sm">
                    {testing === hook.id ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    Test
                  </button>
                  <button onClick={() => toggle(hook.id, hook.active)} className="btn btn-ghost btn-sm">
                    <Plug size={13} /> {hook.active ? "Pause" : "Resume"}
                  </button>
                  <button
                    onClick={async () => {
                      await api(`/api/webhooks/${hook.id}`, { method: "DELETE" });
                      router.refresh();
                    }}
                    className="btn btn-ghost btn-sm text-rose-300"
                  >
                    Remove
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {hook.events.map((event) => (
                  <span
                    key={event}
                    className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[10.5px] text-muted ring-1 ring-line"
                  >
                    {event}
                  </span>
                ))}
              </div>

              <p className="mt-3 font-mono text-[11px] text-faint">
                {hook.lastDeliveryAt
                  ? `last delivery ${relativeTime(hook.lastDeliveryAt)} · status ${
                      hook.lastStatus ?? "—"
                    }${hook.lastError ? ` · ${hook.lastError}` : ""}`
                  : "no deliveries yet"}
                {hook.lastDeliveryAt ? ` · ${formatDateTime(hook.lastDeliveryAt)}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}

      {open ? (
        <form onSubmit={create} className="panel space-y-4 p-5 animate-pop">
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              <span className="label mb-2 block">Name</span>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input"
                placeholder="Slack #incidents"
              />
            </label>
            <label>
              <span className="label mb-2 block">Endpoint URL</span>
              <input
                required
                type="url"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                className="input"
                placeholder="https://hooks.example.com/opsdeck"
              />
            </label>
            <label className="sm:col-span-2">
              <span className="label mb-2 block">Signing secret (optional)</span>
              <input
                value={form.secret}
                onChange={(e) => setForm({ ...form, secret: e.target.value })}
                className="input"
                placeholder="auto-generated when empty"
              />
            </label>
          </div>

          <div>
            <span className="label mb-2 block">Events</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {EVENTS.map((event) => {
                const checked = form.events.includes(event.value);
                return (
                  <label
                    key={event.value}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13px] transition",
                      checked ? "border-accent/40 bg-accent/10 text-ink" : "border-line text-muted",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() =>
                        setForm({
                          ...form,
                          events: checked
                            ? form.events.filter((e) => e !== event.value)
                            : [...form.events, event.value],
                        })
                      }
                    />
                    <span className={cn("size-2 rounded-full", checked ? "bg-accent" : "bg-faint")} />
                    <span className="flex-1">{event.label}</span>
                    <span className="font-mono text-[10px] text-faint">{event.value}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {error ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </p>
          ) : null}

          <div className="flex gap-2">
            <button type="submit" disabled={pending || form.events.length === 0} className="btn btn-primary btn-sm">
              {pending ? <Loader2 size={13} className="animate-spin" /> : <WebhookIcon size={13} />}
              Register webhook
            </button>
            <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button onClick={() => setOpen(true)} className="btn btn-primary">
          <WebhookIcon size={15} /> Register webhook
        </button>
      )}
    </div>
  );
}
