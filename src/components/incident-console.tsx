"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronRight,
  Copy,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Send,
  Upload,
  X,
} from "lucide-react";
import { api } from "@/lib/client";
import {
  INCIDENT_STATUS,
  INCIDENT_STATUS_ORDER,
  SEVERITY,
  SEVERITY_ORDER,
  cn,
  formatDate,
  formatDateTime,
  relativeTime,
  toInputValue,
} from "@/lib/utils";
import { buildIncidentTimeline, type TimelineEvent } from "@/lib/incident-timeline";

type ActionItem = {
  id: number;
  title: string;
  owner: string | null;
  priority: string;
  dueDate: string | Date | null;
  done: boolean;
};

export function StatusStepper({
  incidentId,
  current,
  disabled,
}: {
  incidentId: number;
  current: keyof typeof INCIDENT_STATUS;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);

  const setStatus = async (status: keyof typeof INCIDENT_STATUS) => {
    setPending(status);
    await api(`/api/incidents/${incidentId}`, { method: "PATCH", body: { status } });
    setPending(null);
    router.refresh();
  };

  const currentIndex = INCIDENT_STATUS_ORDER.indexOf(current);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {INCIDENT_STATUS_ORDER.map((status, index) => {
        const meta = INCIDENT_STATUS[status];
        const reached = index <= currentIndex;
        return (
          <button
            key={status}
            disabled={disabled || pending !== null}
            onClick={() => setStatus(status)}
            className={cn(
              "group flex items-center gap-2 rounded-xl border px-3 py-2 text-[12px] font-medium transition",
              status === current
                ? "border-accent/50 bg-accent/10 text-ink"
                : reached
                  ? "border-line bg-surface-2 text-muted"
                  : "border-line/70 text-faint hover:border-line-strong hover:text-muted",
              disabled && "cursor-default",
            )}
          >
            <span className={cn("size-1.5 rounded-full", meta.dot, !reached && "opacity-40")} />
            {meta.label}
            {pending === status ? <Loader2 size={12} className="animate-spin" /> : null}
            {index < INCIDENT_STATUS_ORDER.length - 1 ? (
              <ChevronRight size={12} className="text-faint" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function SeveritySwitcher({
  incidentId,
  current,
}: {
  incidentId: number;
  current: keyof typeof SEVERITY;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  return (
    <div className="flex flex-wrap gap-1.5">
      {SEVERITY_ORDER.map((key) => (
        <button
          key={key}
          disabled={pending}
          onClick={async () => {
            setPending(true);
            await api(`/api/incidents/${incidentId}`, { method: "PATCH", body: { severity: key } });
            setPending(false);
            router.refresh();
          }}
          className={cn(
            "chip ring-1 transition",
            key === current ? SEVERITY[key].className : "bg-surface-2 text-faint ring-line hover:text-muted",
          )}
        >
          {pending ? <Loader2 size={10} className="animate-spin" /> : null}
          {SEVERITY[key].label}
        </button>
      ))}
    </div>
  );
}

export function UpdateComposer({
  incidentId,
  currentStatus,
}: {
  incidentId: number;
  currentStatus: keyof typeof INCIDENT_STATUS;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<keyof typeof INCIDENT_STATUS>(currentStatus);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (body.trim().length < 3) return;
    setPending(true);
    setError(null);
    const result = await api(`/api/incidents/${incidentId}/updates`, {
      method: "POST",
      body: { body, status },
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setBody("");
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-line p-5">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="What did you just learn or change? Keep it short and factual."
        className="input min-h-[86px] resize-y"
      />
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as keyof typeof INCIDENT_STATUS)}
          className="input w-auto py-2 text-[13px]"
        >
          {INCIDENT_STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {INCIDENT_STATUS[s].label}
            </option>
          ))}
        </select>
        <button type="submit" disabled={pending || body.trim().length < 3} className="btn btn-primary btn-sm ml-auto">
          {pending ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
          Post update
        </button>
      </div>
      {error ? <p className="text-[11px] text-rose-300">{error}</p> : null}
    </form>
  );
}

export function ActionItems({ incidentId, items }: { incidentId: number; items: ActionItem[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [owner, setOwner] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [pending, setPending] = useState(false);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 3) return;
    setPending(true);
    await api("/api/action-items", {
      method: "POST",
      body: { incidentId, title, owner: owner || null, priority },
    });
    setPending(false);
    setTitle("");
    router.refresh();
  };

  const toggle = async (item: ActionItem) => {
    await api(`/api/action-items/${item.id}`, { method: "PATCH", body: { done: !item.done } });
    router.refresh();
  };

  return (
    <div>
      <ul className="divide-y divide-line/70">
        {items.length === 0 ? (
          <li className="px-5 py-5 text-center text-[12px] text-faint">
            No follow-ups captured yet.
          </li>
        ) : null}
        {items.map((item) => (
          <li key={item.id} className="group flex items-start gap-3 px-5 py-3">
            <button
              onClick={() => toggle(item)}
              className={cn(
                "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition",
                item.done
                  ? "border-accent bg-accent text-[#04222a]"
                  : "border-line-strong text-transparent hover:border-accent",
              )}
              aria-label={item.done ? "Mark as open" : "Mark as done"}
            >
              <Check size={11} />
            </button>
            <div className="min-w-0 flex-1">
              <p className={cn("text-[13px] leading-snug", item.done ? "text-faint line-through" : "text-ink")}>
                {item.title}
              </p>
              <p className="mt-0.5 font-mono text-[10.5px] text-faint">
                {item.owner ?? "unassigned"} · {item.priority}
                {item.dueDate ? ` · due ${formatDate(item.dueDate)}` : ""}
              </p>
            </div>
            <button
              onClick={async () => {
                await api(`/api/action-items/${item.id}`, { method: "DELETE" });
                router.refresh();
              }}
              className="mt-0.5 text-faint opacity-0 transition group-hover:opacity-100 hover:text-rose-300"
              aria-label="Delete action item"
            >
              <X size={13} />
            </button>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="space-y-2 border-t border-line p-5">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a follow-up action…"
          className="input py-2 text-[13px]"
        />
        <div className="flex gap-2">
          <input
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            placeholder="Owner"
            className="input py-2 text-[13px]"
          />
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as "low" | "medium" | "high")}
            className="input w-auto py-2 text-[13px]"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <button type="submit" disabled={pending || title.trim().length < 3} className="btn btn-ghost btn-sm shrink-0">
            {pending ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
            Add
          </button>
        </div>
      </form>
    </div>
  );
}

export function PostmortemEditor({
  incidentId,
  rootCause,
  resolution,
  impact,
}: {
  incidentId: number;
  rootCause: string;
  resolution: string;
  impact: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState({ rootCause, resolution, impact });
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    await api(`/api/incidents/${incidentId}`, { method: "PATCH", body: form });
    setPending(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
    router.refresh();
  };

  return (
    <form onSubmit={save} className="space-y-4 p-5">
      <label className="block">
        <span className="label mb-2 block">Customer impact</span>
        <textarea
          value={form.impact}
          onChange={(e) => setForm({ ...form, impact: e.target.value })}
          className="input min-h-[70px] resize-y"
          placeholder="Duration, affected customers, revenue at risk…"
        />
      </label>
      <label className="block">
        <span className="label mb-2 block">Root cause</span>
        <textarea
          value={form.rootCause}
          onChange={(e) => setForm({ ...form, rootCause: e.target.value })}
          className="input min-h-[80px] resize-y"
          placeholder="What actually broke, and why?"
        />
      </label>
      <label className="block">
        <span className="label mb-2 block">Resolution</span>
        <textarea
          value={form.resolution}
          onChange={(e) => setForm({ ...form, resolution: e.target.value })}
          className="input min-h-[80px] resize-y"
          placeholder="How was it fixed and verified?"
        />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn btn-primary btn-sm">
          {pending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
          Save postmortem
        </button>
        {saved ? <span className="text-[11px] text-emerald-300">Saved</span> : null}
      </div>
    </form>
  );
}

export function TimelineGreeting({ createdAt }: { createdAt: string | Date }) {
  return <span className="text-[11px] text-faint">opened {relativeTime(createdAt)}</span>;
}

type IncidentCard = { id: number; ref: string; title: string };

export function RelatedIncidents({
  incidentId,
  duplicateOf,
  duplicates,
  links,
  options,
}: {
  incidentId: number;
  duplicateOf: IncidentCard | null;
  duplicates: IncidentCard[];
  links: { linkId: number; other: IncidentCard }[];
  options: IncidentCard[];
}) {
  const router = useRouter();
  const [linkTarget, setLinkTarget] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addLink = async (event: FormEvent) => {
    event.preventDefault();
    if (!linkTarget) return;
    setPending(true);
    setError(null);
    const result = await api(`/api/incidents/${incidentId}/links`, {
      method: "POST",
      body: { linkedIncidentId: Number(linkTarget) },
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setLinkTarget("");
    router.refresh();
  };

  const removeLink = async (linkId: number) => {
    await api(`/api/incidents/${incidentId}/links/${linkId}`, { method: "DELETE" });
    router.refresh();
  };

  const markDuplicate = async (targetId: string) => {
    await api(`/api/incidents/${incidentId}`, {
      method: "PATCH",
      body: { duplicateOfId: targetId ? Number(targetId) : null },
    });
    router.refresh();
  };

  return (
    <div className="space-y-4 p-5 text-[13px]">
      {duplicateOf ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5">
          <span className="flex items-center gap-2 text-amber-200">
            <Copy size={13} /> Duplicate of{" "}
            <Link href={`/incidents/${duplicateOf.id}`} className="link-underline font-medium">
              {duplicateOf.ref}
            </Link>
          </span>
          <button onClick={() => markDuplicate("")} className="text-faint hover:text-muted">
            <X size={13} />
          </button>
        </div>
      ) : (
        <label className="block">
          <span className="label mb-2 block">Mark as duplicate of</span>
          <select
            defaultValue=""
            onChange={(e) => e.target.value && markDuplicate(e.target.value)}
            className="input"
          >
            <option value="">not a duplicate</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.ref} — {o.title}
              </option>
            ))}
          </select>
        </label>
      )}

      {duplicates.length > 0 ? (
        <div className="space-y-1.5">
          <p className="label">Marked as duplicates of this incident</p>
          {duplicates.map((d) => (
            <Link
              key={d.id}
              href={`/incidents/${d.id}`}
              className="flex items-center gap-2 text-faint link-underline hover:text-muted"
            >
              <Copy size={12} /> {d.ref} — {d.title}
            </Link>
          ))}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <p className="label">Related incidents</p>
        {links.length === 0 ? (
          <p className="text-[12px] text-faint">No linked incidents yet.</p>
        ) : (
          links.map(({ linkId, other }) => (
            <div key={linkId} className="group flex items-center gap-2">
              <Link
                href={`/incidents/${other.id}`}
                className="flex min-w-0 flex-1 items-center gap-2 text-faint link-underline hover:text-muted"
              >
                <Link2 size={12} className="shrink-0" />
                <span className="truncate">
                  {other.ref} — {other.title}
                </span>
              </Link>
              <button
                onClick={() => removeLink(linkId)}
                className="text-faint opacity-0 transition group-hover:opacity-100 hover:text-rose-300"
                aria-label="Remove link"
              >
                <X size={12} />
              </button>
            </div>
          ))
        )}
      </div>

      <form onSubmit={addLink} className="flex gap-2">
        <select
          value={linkTarget}
          onChange={(e) => setLinkTarget(e.target.value)}
          className="input py-2 text-[12.5px]"
        >
          <option value="">Link to incident…</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.ref} — {o.title}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={pending || !linkTarget}
          className="btn btn-ghost btn-sm shrink-0"
        >
          {pending ? <Loader2 size={13} className="animate-spin" /> : <Link2 size={13} />}
          Link
        </button>
      </form>
      {error ? <p className="text-[11.5px] text-rose-300">{error}</p> : null}
    </div>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type IncidentAttachment = {
  id: number;
  filename: string;
  mimeType: string;
  size: number;
  authorName: string | null;
  createdAt: string | Date;
};

export function IncidentAttachments({
  incidentId,
  attachments,
}: {
  incidentId: number;
  attachments: IncidentAttachment[];
}) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formEl = event.currentTarget;
    const input = formEl.elements.namedItem("file") as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;

    setUploading(true);
    setError(null);
    const body = new FormData();
    body.append("file", file);
    const res = await fetch(`/api/incidents/${incidentId}/attachments`, { method: "POST", body });
    setUploading(false);
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      setError(typeof payload.error === "string" ? payload.error : "Upload failed");
      return;
    }
    formEl.reset();
    router.refresh();
  };

  const remove = async (id: number) => {
    await api(`/api/incidents/${incidentId}/attachments/${id}`, { method: "DELETE" });
    router.refresh();
  };

  return (
    <div className="space-y-3 p-5">
      {attachments.length === 0 ? (
        <p className="text-[12px] text-faint">No attachments yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {attachments.map((a) => (
            <li key={a.id} className="group flex items-center gap-2 text-[13px]">
              {a.mimeType.startsWith("image/") ? (
                <ImageIcon size={13} className="shrink-0 text-faint" />
              ) : (
                <FileText size={13} className="shrink-0 text-faint" />
              )}
              <a
                href={`/api/incidents/${incidentId}/attachments/${a.id}`}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-accent link-underline"
              >
                {a.filename}
              </a>
              <span className="shrink-0 font-mono text-[10.5px] text-faint">{formatBytes(a.size)}</span>
              <button
                onClick={() => remove(a.id)}
                className="shrink-0 text-faint opacity-0 transition group-hover:opacity-100 hover:text-rose-300"
                aria-label="Delete attachment"
              >
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={upload} className="flex items-center gap-2 border-t border-line/70 pt-3">
        <input
          type="file"
          name="file"
          className="flex-1 text-[12px] text-faint file:mr-2 file:rounded-lg file:border-0 file:bg-canvas-2 file:px-2.5 file:py-1.5 file:text-[12px] file:text-muted"
        />
        <button type="submit" disabled={uploading} className="btn btn-ghost btn-sm shrink-0">
          {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
        </button>
      </form>
      {error ? <p className="text-[11.5px] text-rose-300">{error}</p> : null}
    </div>
  );
}

export function IncidentEditForm({
  incidentId,
  title,
  severity,
  serviceId,
  commanderId,
  runbookId,
  detectedAt,
  services,
  runbooks,
  commanders,
}: {
  incidentId: number;
  title: string;
  severity: keyof typeof SEVERITY;
  serviceId: number | null;
  commanderId: number | null;
  runbookId: number | null;
  detectedAt: string | Date;
  services: { id: number; name: string }[];
  runbooks: { id: number; title: string }[];
  commanders: { id: number; name: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title,
    severity,
    serviceId: serviceId ? String(serviceId) : "",
    commanderId: commanderId ? String(commanderId) : "",
    runbookId: runbookId ? String(runbookId) : "",
    detectedAt: toInputValue(detectedAt),
  });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await api(`/api/incidents/${incidentId}`, {
      method: "PATCH",
      body: {
        title: form.title,
        severity: form.severity,
        serviceId: form.serviceId ? Number(form.serviceId) : null,
        commanderId: form.commanderId ? Number(form.commanderId) : null,
        runbookId: form.runbookId ? Number(form.runbookId) : null,
        detectedAt: form.detectedAt ? new Date(form.detectedAt).toISOString() : undefined,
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
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-ghost btn-sm"
      >
        <Pencil size={13} /> Edit details
      </button>
    );
  }

  return (
    <form onSubmit={save} className="space-y-4 rounded-2xl border border-line/80 bg-canvas-2/60 p-4">
      <div className="flex items-center justify-between">
        <span className="label">Edit incident details</span>
        <button type="button" onClick={() => setOpen(false)} className="text-faint hover:text-muted">
          <X size={14} />
        </button>
      </div>

      <label className="block">
        <span className="label mb-2 block">Title</span>
        <input
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          minLength={4}
          required
          className="input"
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label mb-2 block">Severity</span>
          <select
            value={form.severity}
            onChange={(e) => setForm({ ...form, severity: e.target.value as keyof typeof SEVERITY })}
            className="input"
          >
            {SEVERITY_ORDER.map((key) => (
              <option key={key} value={key}>
                {SEVERITY[key].label} · {SEVERITY[key].title}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label mb-2 block">Detected at</span>
          <input
            type="datetime-local"
            value={form.detectedAt}
            onChange={(e) => setForm({ ...form, detectedAt: e.target.value })}
            className="input"
          />
        </label>
        <label className="block">
          <span className="label mb-2 block">Service</span>
          <select
            value={form.serviceId}
            onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
            className="input"
          >
            <option value="">unassigned</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label mb-2 block">Commander</span>
          <select
            value={form.commanderId}
            onChange={(e) => setForm({ ...form, commanderId: e.target.value })}
            className="input"
          >
            <option value="">unassigned</option>
            {commanders.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="label mb-2 block">Runbook</span>
          <select
            value={form.runbookId}
            onChange={(e) => setForm({ ...form, runbookId: e.target.value })}
            className="input"
          >
            <option value="">none</option>
            {runbooks.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className="btn btn-primary btn-sm">
        {pending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
        Save changes
      </button>
    </form>
  );
}

export function IncidentGanttTimeline({
  detectedAt,
  resolvedAt,
  updates,
}: {
  detectedAt: string | Date;
  resolvedAt: string | Date | null;
  updates: TimelineEvent[];
}) {
  const segments = buildIncidentTimeline(detectedAt, resolvedAt, updates);
  const totalMs = Math.max(
    1,
    segments.at(-1)!.end.getTime() - segments[0]!.start.getTime(),
  );

  return (
    <div className="space-y-2">
      <div className="flex h-7 w-full overflow-hidden rounded-full border border-line/80 bg-canvas-2/60">
        {segments.map((segment, index) => {
          const widthPct = Math.max(
            2,
            ((segment.end.getTime() - segment.start.getTime()) / totalMs) * 100,
          );
          const meta = INCIDENT_STATUS[segment.status];
          return (
            <div
              key={index}
              title={`${meta.label} · ${formatDateTime(segment.start)} → ${
                segment.ongoing ? "now" : formatDateTime(segment.end)
              }`}
              style={{ width: `${widthPct}%` }}
              className={cn(
                "flex items-center justify-center border-r border-canvas/40 text-[10px] font-medium last:border-r-0",
                meta.className,
                segment.ongoing && "animate-pulse",
              )}
            >
              {widthPct > 8 ? meta.label : ""}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-3 text-[10.5px] text-faint">
        {segments.map((segment, index) => (
          <span key={index} className="inline-flex items-center gap-1.5">
            <span className={cn("size-1.5 rounded-full", INCIDENT_STATUS[segment.status].dot)} />
            {INCIDENT_STATUS[segment.status].label}
            {" · "}
            {segment.ongoing
              ? "ongoing"
              : `${Math.round((segment.end.getTime() - segment.start.getTime()) / 60000)}m`}
          </span>
        ))}
      </div>
    </div>
  );
}
