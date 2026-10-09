"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Loader2 } from "lucide-react";
import { api } from "@/lib/client";

function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(
    date.getUTCHours(),
  )}:${pad(date.getUTCMinutes())}`;
}

export function ShiftForm({
  members,
  services,
}: {
  members: { id: number; name: string }[];
  services: { id: number; name: string }[];
}) {
  const router = useRouter();
  const now = new Date();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    rotation: "Primary",
    userId: members[0] ? String(members[0].id) : "",
    serviceId: "",
    startsAt: toLocalInput(now),
    endsAt: toLocalInput(new Date(now.getTime() + 24 * 60 * 60 * 1000)),
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await api("/api/oncall", {
      method: "POST",
      body: {
        rotation: form.rotation,
        userId: Number(form.userId),
        serviceId: form.serviceId ? Number(form.serviceId) : null,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
      },
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOpen(false);
    router.refresh();
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="btn btn-primary">
        <CalendarPlus size={15} /> Schedule shift
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="panel w-full space-y-4 p-5 animate-pop">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label>
          <span className="label mb-2 block">Rotation</span>
          <input
            value={form.rotation}
            onChange={(e) => setForm({ ...form, rotation: e.target.value })}
            className="input"
            list="rotations"
          />
          <datalist id="rotations">
            {["Primary", "Secondary", "Escalation", "Weekend"].map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
        <label>
          <span className="label mb-2 block">Responder</span>
          <select
            value={form.userId}
            onChange={(e) => setForm({ ...form, userId: e.target.value })}
            className="input"
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label mb-2 block">Service scope</span>
          <select
            value={form.serviceId}
            onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
            className="input"
          >
            <option value="">All services (escalation)</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label mb-2 block">Starts (UTC)</span>
          <input
            type="datetime-local"
            value={form.startsAt}
            onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
            className="input"
          />
        </label>
        <label>
          <span className="label mb-2 block">Ends (UTC)</span>
          <input
            type="datetime-local"
            value={form.endsAt}
            onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
            className="input"
          />
        </label>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {error}
        </p>
      ) : null}

      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="btn btn-primary btn-sm">
          {pending ? <Loader2 size={13} className="animate-spin" /> : <CalendarPlus size={13} />}
          Save shift
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}
