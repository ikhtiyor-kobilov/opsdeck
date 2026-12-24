"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, KanbanSquare, Loader2, Lock, Pin, PinOff, Users } from "lucide-react";
import { useConsole } from "@/components/console-context";
import { ActionButton, ErrorNote, useAction, useToast } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { MarkdownEditor } from "@/components/markdown-editor";
import { Time } from "@/components/time";
import type { Document } from "@/db/schema";
import { api } from "@/lib/client";
import type { NoteCard as NoteCardData } from "@/lib/knowledge/queries";
import { calloutLabels, noteTitle, renderMarkdown, toggleTask } from "@/lib/markdown";
import { cn } from "@/lib/utils";

/** Write first, sort later: one box, no fields. */
export function NoteComposer() {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [body, setBody] = useState("");
  const save = () => {
    if (!body.trim() || pending) return;
    void run("/api/notes", { method: "POST", body: { body } }, { toast: t("note.saved"), then: () => setBody("") });
  };
  return (
    <div className="panel overflow-hidden">
      <MarkdownEditor value={body} onChange={setBody} label={t("note.new")} placeholder={t("note.placeholder")} minHeight={84} onSubmit={save} className="border-0" />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-2.5">
        <span className="text-[13px] text-muted">{t("note.privateHint")}</span>
        <button type="button" onClick={save} disabled={pending || !body.trim()} className="btn btn-primary btn-sm">
          {pending ? <Loader2 size={14} className="animate-spin" /> : null} {t("common.save")}
        </button>
      </div>
      <ErrorNote className="m-3 mt-0">{error}</ErrorNote>
    </div>
  );
}

export function NoteCard({ note, mine }: { note: NoteCardData; mine: boolean }) {
  const { t } = useI18n();
  const html = useMemo(() => {
    // A title taken from the first line would stand there twice.
    const body = note.title === noteTitle(note.body) ? note.body.replace(/^\s*\S.*\n?/, "") : note.body;
    return renderMarkdown(body.trim() ? body : note.body, calloutLabels(t));
  }, [note.title, note.body, t]);
  return (
    <article className="panel note-card">
      <h2 className="flex items-start gap-2 text-[15.5px]">
        <Link href={`/notes/${note.id}`} className="stretched flex-1">
          {note.title || t("note.untitled")}
        </Link>
        {note.pinned ? <Pin size={15} className="mt-1 shrink-0 text-accent" aria-label={t("note.pinned")} /> : null}
      </h2>
      <div className="md md-card" dangerouslySetInnerHTML={{ __html: html }} />
      <p className="mt-auto flex items-center gap-2 pt-1 text-[13px] text-muted">
        {note.visibility === "team" ? <Users size={14} aria-label={t("vis.team")} /> : <Lock size={14} aria-label={t("vis.private")} />}
        <span className="min-w-0 flex-1 truncate">{mine ? note.tags.join(", ") : note.ownerName}</span>
        <Time value={note.updatedAt} style="relative" />
      </p>
    </article>
  );
}

const SAVE_AFTER_MS = 900;

/** Opens as a page to read; saves itself while being written. */
export function NoteEditor({ note, canEdit, canControl }: { note: Document; canEdit: boolean; canControl: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const { open, can } = useConsole();
  const { run, pending, error: actionError } = useAction();
  const [form, setForm] = useState({ title: note.title, body: note.body, tags: note.tags.join(", ") });
  const [flags, setFlags] = useState({ pinned: note.pinned, visibility: note.visibility });
  const [writing, setWriting] = useState(canEdit && !note.body.trim());
  const [state, setState] = useState<"saved" | "dirty" | "saving">("saved");
  const [error, setError] = useState<string | null>(null);
  const version = useRef(note.version);
  const latest = useRef(form);
  const queue = useRef(Promise.resolve());

  /** One save at a time: the next one starts from the version the previous one produced. */
  const save = useCallback(
    (patch: Record<string, unknown>) => {
      queue.current = queue.current.then(async () => {
        setState("saving");
        const result = await api<{ item: Document }>(`/api/notes/${note.id}`, { method: "PATCH", body: { ...patch, baseVersion: version.current } });
        if (result.ok) version.current = result.data.item.version;
        setError(result.ok ? null : result.error);
        setState((current) => (result.ok ? (current === "saving" ? "saved" : current) : "dirty"));
      });
      return queue.current;
    },
    [note.id],
  );
  const saveText = useCallback(() => {
    const { title, body, tags } = latest.current;
    return save({ title: title.trim() || noteTitle(body), body, tags: [...new Set(tags.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 10) });
  }, [save]);

  useEffect(() => {
    if (state !== "dirty" || error) return;
    const timer = setTimeout(() => void saveText(), SAVE_AFTER_MS);
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeunload", warn);
    };
  }, [state, form, error, saveText]);

  // Leaving within the pause before a save must not lose the last words.
  const unsaved = useRef(false);
  useEffect(() => {
    unsaved.current = state === "dirty";
  }, [state]);
  useEffect(
    () => () => {
      if (unsaved.current) void saveText();
    },
    [saveText],
  );

  const edit = (patch: Partial<typeof form>) => {
    latest.current = { ...latest.current, ...patch };
    setForm(latest.current);
    setError(null);
    setState("dirty");
  };
  const flag = (patch: Partial<typeof flags>) => {
    setFlags({ ...flags, ...patch });
    void save(patch).then(() => router.refresh());
  };
  const html = useMemo(() => (writing ? "" : renderMarkdown(form.body, calloutLabels(t))), [writing, form.body, t]);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start gap-3">
        {writing ? (
          <input aria-label={t("note.title")} maxLength={160} placeholder={t("note.titleHint")} className="input flex-1 basis-72 text-[18px] font-semibold" value={form.title} onChange={(event) => edit({ title: event.target.value })} />
        ) : (
          <h1 className="min-w-0 flex-1 basis-72 text-[clamp(21px,2.4vw,27px)]">{form.title || t("note.untitled")}</h1>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => flag({ pinned: !flags.pinned })}>
                {flags.pinned ? <PinOff size={15} /> : <Pin size={15} />} {t(flags.pinned ? "note.unpin" : "note.pin")}
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setWriting(!writing)}>
                {t(writing ? "note.read" : "common.edit")}
              </button>
            </>
          ) : null}
        </div>
      </header>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-muted" aria-live="polite">
        <span className="inline-flex items-center gap-1.5">
          {flags.visibility === "team" ? <Users size={14} /> : <Lock size={14} />} {t(flags.visibility === "team" ? "vis.team" : "vis.private")}
        </span>
        {note.ownerName ? <span>{note.ownerName}</span> : null}
        <Time value={note.updatedAt} />
        {canEdit ? <span>{t(`note.state.${state}`)}</span> : null}
      </p>
      <ErrorNote>{error ?? actionError}</ErrorNote>

      {writing ? (
        <div className="panel overflow-hidden">
          <MarkdownEditor value={form.body} onChange={(body) => edit({ body })} label={t("note.text")} placeholder={t("note.placeholder")} minHeight={340} autoFocus className="border-0" />
        </div>
      ) : (
        <div
          className={cn("panel md px-5 py-4 sm:px-7 sm:py-6", canEdit && "md-live")}
          onClick={(event) => {
            const item = (event.target as HTMLElement).closest(".md-task");
            if (!item || !canEdit || (event.target as HTMLElement).closest("a")) return;
            edit({ body: toggleTask(latest.current.body, [...event.currentTarget.querySelectorAll(".md-task")].indexOf(item)) });
          }}
          dangerouslySetInnerHTML={{ __html: html || `<p>${t("md.empty")}</p>` }}
        />
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        {writing ? (
          <label className="block w-full max-w-sm">
            <span className="label mb-1 block">{t("rb.field.tags")}</span>
            <input className="input" placeholder={t("rb.tagsHint")} value={form.tags} onChange={(event) => edit({ tags: event.target.value })} />
          </label>
        ) : (
          <p className="text-[13.5px] text-muted">{form.tags}</p>
        )}
        <div className="flex flex-wrap items-start gap-2">
          {canControl && canEdit ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => flag({ visibility: flags.visibility === "team" ? "private" : "team" })}>
              {flags.visibility === "team" ? <Lock size={15} /> : <Users size={15} />} {t(flags.visibility === "team" ? "note.makePrivate" : "note.share")}
            </button>
          ) : null}
          {open.has("tasks") && can.task ? (
            <button
              type="button"
              disabled={pending}
              className="btn btn-ghost btn-sm"
              onClick={() => void run<{ task: { id: number; ref: string } }>("/api/tasks", { method: "POST", body: { title: (form.title || noteTitle(form.body) || t("note.untitled")).slice(0, 200), description: form.body.slice(0, 10_000) } }, { then: ({ task }) => { toast(t("note.taskMade", { ref: task.ref })); router.push(`/tasks?open=${task.id}`); } })}
            >
              <KanbanSquare size={15} /> {t("note.toTask")}
            </button>
          ) : null}
          {open.has("documents") && can.document ? (
            <button
              type="button"
              disabled={pending}
              className="btn btn-ghost btn-sm"
              onClick={() => void run<{ item: { id: number } }>("/api/documents", { method: "POST", body: { title: (form.title || noteTitle(form.body)).padEnd(3, "."), body: form.body, kind: "guide", visibility: "private" } }, { then: ({ item }) => router.push(`/documents/${item.id}/edit`) })}
            >
              <FileText size={15} /> {t("note.toDocument")}
            </button>
          ) : null}
          {canControl ? (
            <ActionButton url={`/api/notes/${note.id}`} method="DELETE" confirm={t("common.deleteAsk")} toast={t("common.deleted")} then={() => router.push("/notes")}>
              {t("common.delete")}
            </ActionButton>
          ) : null}
        </div>
      </div>
    </div>
  );
}
