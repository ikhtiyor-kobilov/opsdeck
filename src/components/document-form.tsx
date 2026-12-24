"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2 } from "lucide-react";
import { CheckField, ErrorNote, Field, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { MarkdownEditor } from "@/components/markdown-editor";
import type { Document } from "@/db/schema";
import { PAPER_KINDS, type PaperKind } from "@/lib/knowledge/options";
import type { PaperTemplate } from "@/lib/knowledge/templates";

export function DocumentForm({ document, folders, templates = [], canControl = true }: { document: Document | null; folders: string[]; templates?: PaperTemplate[]; canControl?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({
    title: document?.title ?? "",
    body: document?.body ?? "",
    kind: (document?.kind ?? "guide") as PaperKind,
    folder: document?.folder ?? "",
    tags: (document?.tags ?? []).join(", "),
    visibility: document?.visibility ?? "team",
    pinned: document?.pinned ?? false,
  });
  const [dirty, setDirty] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const set = (patch: Partial<typeof form>) => {
    setForm((current) => ({ ...current, ...patch }));
    setDirty(true);
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = () =>
    void run<{ item: { id: number } }>(
      document ? `/api/documents/${document.id}` : "/api/documents",
      {
        method: document ? "PATCH" : "POST",
        body: { ...form, tags: [...new Set(form.tags.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 10), ...(document ? { baseVersion: document.version } : {}) },
      },
      {
        toast: t("common.saved"),
        then: ({ item }) => {
          setDirty(false);
          router.push(`/documents/${item.id}`);
        },
      },
    );

  return (
    <form
      ref={ref}
      className="grid items-start gap-4 lg:grid-cols-[1fr_310px]"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          ref.current?.requestSubmit();
        }
      }}
    >
      <div className="space-y-4">
        <div className="panel p-4">
          <Field label={t("rb.field.title")}>
            <input required minLength={3} maxLength={160} autoFocus={!document} className="input text-[16px]" value={form.title} onChange={(event) => set({ title: event.target.value })} />
          </Field>
        </div>
        {templates.length > 0 && !form.body.trim() ? (
          <section className="panel space-y-3 p-4">
            <h2 className="text-[16px]">{t("rb.template")}</h2>
            <ul className="grid gap-2 sm:grid-cols-3">
              {templates.map((template) => (
                <li key={template.kind}>
                  <button type="button" className="template-card" onClick={() => set({ kind: template.kind, body: template.body })}>
                    <span className="flex items-center gap-2.5 text-[14.5px] font-medium">
                      <FileText size={17} className="shrink-0 text-accent" /> {template.title}
                    </span>
                    <span className="mt-1 block text-[13px] text-muted">{template.summary}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className="panel overflow-hidden">
          <MarkdownEditor value={form.body} onChange={(body) => set({ body })} label={t("doc.text")} placeholder={t("doc.placeholder")} minHeight={460} className="border-0" />
        </div>
      </div>
      <aside className="panel space-y-4 p-4 lg:sticky lg:top-20">
        <Field label={t("doc.kind")} hint={t(`doc.kind.${form.kind}.hint`)}>
          <select className="input" value={form.kind} onChange={(event) => set({ kind: event.target.value as PaperKind })}>
            {PAPER_KINDS.map((value) => (
              <option key={value} value={value}>
                {t(`doc.kind.${value}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("doc.folder")} hint={t("doc.folderHint")}>
          <input maxLength={60} list="document-folders" className="input" value={form.folder} onChange={(event) => set({ folder: event.target.value })} />
        </Field>
        <datalist id="document-folders">
          {folders.map((folder) => (
            <option key={folder} value={folder} />
          ))}
        </datalist>
        <Field label={t("rb.field.tags")} hint={t("rb.tagsHint")}>
          <input className="input" value={form.tags} onChange={(event) => set({ tags: event.target.value })} />
        </Field>
        <CheckField label={t("vis.shared")} hint={t("vis.sharedHint")} checked={form.visibility === "team"} disabled={!canControl} onChange={(team) => set({ visibility: team ? "team" : "private" })} />
        <CheckField label={t("doc.pin")} checked={form.pinned} onChange={(pinned) => set({ pinned })} />
        <ErrorNote>{error}</ErrorNote>
        <button type="submit" disabled={pending} className="btn btn-primary w-full">
          {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("common.save")}
        </button>
      </aside>
    </form>
  );
}
