"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, KeyRound, Loader2, LogOut, Monitor, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import { cn, formatDateTime, relativeTime } from "@/lib/utils";

type SessionRow = {
  id: string;
  current: boolean;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  expiresAt: string;
};

const ACCENTS = ["cyan", "violet", "emerald", "amber", "rose"] as const;

function describeAgent(ua: string | null) {
  if (!ua) return "unknown client";
  if (ua.includes("Firefox")) return "Firefox";
  if (ua.includes("Edg/")) return "Edge";
  if (ua.includes("Chrome")) return "Chrome";
  if (ua.includes("Safari")) return "Safari";
  if (ua.includes("curl")) return "curl / automation";
  return "other client";
}

export function ProfileForm({
  name,
  team,
  timezone,
  accent,
  email,
  role,
}: {
  name: string;
  team: string | null;
  timezone: string;
  accent: string;
  email: string;
  role: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState({ name, team: team ?? "", timezone, accent });
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    const result = await api("/api/profile", {
      method: "PATCH",
      body: { ...form, team: form.team || null },
    });
    setPending(false);
    if (result.ok) {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      router.refresh();
    }
  };

  return (
    <form onSubmit={submit} className="panel space-y-5 p-5">
      <div className="flex items-center gap-2">
        <ShieldCheck size={15} className="text-accent" />
        <p className="text-[14px] font-semibold">Your profile</p>
        <span className="ml-auto font-mono text-[11px] text-faint">{email}</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="label mb-2 block">Display name</span>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="input"
            required
            minLength={2}
          />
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
        <label>
          <span className="label mb-2 block">Timezone</span>
          <input
            value={form.timezone}
            onChange={(e) => setForm({ ...form, timezone: e.target.value })}
            className="input"
            list="tz"
          />
          <datalist id="tz">
            {["UTC", "Europe/Berlin", "Europe/London", "Asia/Tashkent", "Asia/Singapore", "America/New_York"].map(
              (tz) => (
                <option key={tz} value={tz} />
              ),
            )}
          </datalist>
        </label>
        <div>
          <span className="label mb-2 block">Avatar accent</span>
          <div className="flex gap-1.5">
            {ACCENTS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setForm({ ...form, accent: option })}
                className={cn(
                  "size-8 rounded-lg ring-2 transition",
                  form.accent === option ? "ring-accent" : "ring-transparent hover:ring-line-strong",
                )}
                aria-label={option}
              >
                <span
                  className={cn(
                    "block size-full rounded-md",
                    option === "cyan" && "bg-cyan-400",
                    option === "violet" && "bg-violet-400",
                    option === "emerald" && "bg-emerald-400",
                    option === "amber" && "bg-amber-300",
                    option === "rose" && "bg-rose-400",
                  )}
                />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn btn-primary btn-sm">
          {pending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
          Save profile
        </button>
        {saved ? <span className="text-[11px] text-emerald-300">Saved</span> : null}
        <span className="label ml-auto">role: {role}</span>
      </div>
    </form>
  );
}

export function PasswordForm() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirm) {
      setMessage({ tone: "error", text: "New passwords do not match" });
      return;
    }
    setPending(true);
    setMessage(null);
    const result = await api("/api/auth/password", {
      method: "PATCH",
      body: { currentPassword, newPassword },
    });
    setPending(false);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.error });
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirm("");
    setMessage({
      tone: "ok",
      text: "Password updated. All other sessions were signed out.",
    });
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="panel space-y-4 p-5">
      <div className="flex items-center gap-2">
        <KeyRound size={15} className="text-accent" />
        <p className="text-[14px] font-semibold">Change password</p>
      </div>

      <label className="block">
        <span className="label mb-2 block">Current password</span>
        <input
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          className="input"
          required
          autoComplete="current-password"
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="label mb-2 block">New password</span>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="input"
            required
            minLength={10}
            autoComplete="new-password"
          />
        </label>
        <label>
          <span className="label mb-2 block">Confirm new password</span>
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="input"
            required
            minLength={10}
            autoComplete="new-password"
          />
        </label>
      </div>
      <p className="text-[11px] text-faint">
        Minimum 10 characters with upper, lower case and a number. Changing your password signs out
        every other device.
      </p>

      {message ? (
        <p
          className={cn(
            "rounded-xl px-3.5 py-2.5 text-xs",
            message.tone === "ok"
              ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border border-rose-500/30 bg-rose-500/10 text-rose-200",
          )}
        >
          {message.text}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className="btn btn-primary btn-sm">
        {pending ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />}
        Update password
      </button>
    </form>
  );
}

export function SessionsPanel() {
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    api<{ sessions: SessionRow[] }>("/api/auth/sessions").then((result) => {
      if (active && result.ok) setSessions(result.data.sessions);
    });
    return () => {
      active = false;
    };
  }, []);

  const revoke = async () => {
    setPending(true);
    await api("/api/auth/sessions", { method: "DELETE" });
    const result = await api<{ sessions: SessionRow[] }>("/api/auth/sessions");
    if (result.ok) setSessions(result.data.sessions);
    setPending(false);
  };

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="flex items-center gap-2">
          <Monitor size={15} className="text-accent" />
          <p className="text-[14px] font-semibold">Active sessions</p>
        </div>
        <button onClick={revoke} disabled={pending || !sessions?.length} className="btn btn-ghost btn-sm">
          {pending ? <Loader2 size={13} className="animate-spin" /> : <LogOut size={13} />}
          Sign out other devices
        </button>
      </div>

      {sessions === null ? (
        <div className="space-y-3 p-5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton h-10 w-full" />
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-line/70">
          {sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <span className="font-mono text-[11px] text-faint">{session.id}</span>
              <span className="text-[13px]">{describeAgent(session.userAgent)}</span>
              <span className="font-mono text-[11px] text-faint">{session.ip ?? "no ip"}</span>
              <span className="ml-auto flex items-center gap-3 font-mono text-[11px] text-faint">
                {session.current ? (
                  <span className="chip bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
                    this device
                  </span>
                ) : null}
                <span>started {relativeTime(session.createdAt)}</span>
                <span>expires {formatDateTime(session.expiresAt)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DangerHint() {
  return (
    <p className="flex items-center gap-2 text-[11px] text-faint">
      <Trash2 size={12} /> Account deletion is performed by a workspace admin from Team &amp; access.
    </p>
  );
}
