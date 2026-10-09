"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldOff, UserPlus } from "lucide-react";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

const ACCENTS = ["cyan", "violet", "emerald", "amber", "rose"] as const;

export function InviteForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    role: "viewer" as "admin" | "editor" | "viewer",
    team: "",
    password: "",
    accent: "cyan" as (typeof ACCENTS)[number],
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await api("/api/team", {
      method: "POST",
      body: { ...form, team: form.team || null },
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setForm({ ...form, name: "", email: "", password: "" });
    setOpen(false);
    router.refresh();
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="btn btn-primary">
        <UserPlus size={15} /> Add member
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="panel w-full space-y-4 p-5 animate-pop">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label>
          <span className="label mb-2 block">Full name</span>
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="input"
          />
        </label>
        <label>
          <span className="label mb-2 block">Email</span>
          <input
            required
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="input"
          />
        </label>
        <label>
          <span className="label mb-2 block">Temporary password</span>
          <input
            required
            minLength={8}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="input"
            placeholder="min 8 characters"
          />
        </label>
        <label>
          <span className="label mb-2 block">Role</span>
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value as typeof form.role })}
            className="input"
          >
            <option value="viewer">Viewer — read only</option>
            <option value="editor">Editor — respond & author</option>
            <option value="admin">Admin — full access</option>
          </select>
        </label>
        <label>
          <span className="label mb-2 block">Team</span>
          <input
            value={form.team}
            onChange={(e) => setForm({ ...form, team: e.target.value })}
            className="input"
            placeholder="Platform SRE"
          />
        </label>
        <div>
          <span className="label mb-2 block">Avatar accent</span>
          <div className="flex gap-1.5">
            {ACCENTS.map((accent) => (
              <button
                key={accent}
                type="button"
                onClick={() => setForm({ ...form, accent })}
                className={cn(
                  "size-8 rounded-lg ring-2 transition",
                  form.accent === accent ? "ring-accent" : "ring-transparent",
                )}
              >
                <span
                  className={cn(
                    "block size-full rounded-md",
                    accent === "cyan" && "bg-cyan-400",
                    accent === "violet" && "bg-violet-400",
                    accent === "emerald" && "bg-emerald-400",
                    accent === "amber" && "bg-amber-300",
                    accent === "rose" && "bg-rose-400",
                  )}
                />
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {error}
        </p>
      ) : null}

      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="btn btn-primary btn-sm">
          {pending ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
          Create account
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function RoleControls({
  userId,
  role,
  active,
  totpEnabled,
}: {
  userId: number;
  role: "admin" | "editor" | "viewer";
  active: boolean;
  totpEnabled?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const patch = async (body: Record<string, unknown>) => {
    setPending(true);
    await api(`/api/team/${userId}`, { method: "PATCH", body });
    setPending(false);
    router.refresh();
  };

  return (
    <div className="flex items-center gap-1.5">
      <select
        value={role}
        disabled={pending}
        onChange={(e) => patch({ role: e.target.value })}
        className="input w-auto py-1.5 text-[12px]"
      >
        <option value="admin">Admin</option>
        <option value="editor">Editor</option>
        <option value="viewer">Viewer</option>
      </select>
      <button
        onClick={() => patch({ active: !active })}
        disabled={pending}
        className={cn(
          "chip ring-1 transition",
          active
            ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
            : "bg-slate-500/15 text-slate-400 ring-slate-500/30",
        )}
      >
        {pending ? <Loader2 size={10} className="animate-spin" /> : null}
        {active ? "active" : "disabled"}
      </button>
      {totpEnabled ? (
        <button
          onClick={() => {
            if (confirm("Reset 2FA for this user? They will sign in with just their password and can re-enroll.")) {
              void patch({ resetTotp: true });
            }
          }}
          disabled={pending}
          title="Reset two-factor authentication (locked-out device / lost recovery codes)"
          className="chip bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30"
        >
          <ShieldOff size={11} />
          2FA
        </button>
      ) : null}
    </div>
  );
}
