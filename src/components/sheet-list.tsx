"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Loader2, Plus } from "lucide-react";
import { CheckField, ErrorNote, Field, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import type { Sheet as SheetRecord } from "@/db/schema";
import { api } from "@/lib/client";
import { readSpreadsheet } from "@/lib/knowledge/excel";
import { importGrid, MAX_ROWS, ROWS_PER_REQUEST, type SheetColumn } from "@/lib/knowledge/sheets";
import { cn } from "@/lib/utils";

/** Short, random and valid as an object key; unique within one table is all it has to be. */
export const newColumnId = () => `c${Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => (byte % 36).toString(36)).join("")}`;

export function NewSheet() {
  const { t } = useI18n();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", team: true });
  const starter = (): SheetColumn[] => [
    { id: newColumnId(), name: t("common.name"), type: "text" },
    { id: newColumnId(), name: t("common.status"), type: "select", options: [t("sh.start.new"), t("sh.start.doing"), t("sh.start.done")] },
    { id: newColumnId(), name: t("sh.type.date"), type: "date" },
    { id: newColumnId(), name: t("sh.type.image"), type: "image" },
    { id: newColumnId(), name: t("sh.start.note"), type: "text" },
  ];
  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        <Plus size={16} /> {t("sh.new")}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("sh.new")}>
        <SheetForm
          pending={pending}
          error={error}
          submit={t("sh.create")}
          onSubmit={() => void run<{ sheet: SheetRecord }>("/api/sheets", { method: "POST", body: { title: form.title, description: form.description, visibility: form.team ? "team" : "private", columns: starter() } }, { then: ({ sheet }) => router.push(`/sheets/${sheet.id}`) })}
        >
          <Field label={t("rb.field.title")}>
            <input autoFocus required minLength={2} maxLength={120} className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </Field>
          <Field label={t("common.description")}>
            <input maxLength={400} className="input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </Field>
          <CheckField label={t("vis.shared")} hint={t("vis.sharedHint")} checked={form.team} onChange={(team) => setForm({ ...form, team })} />
          <p className="text-[13.5px] text-muted">{t("sh.newHint")}</p>
        </SheetForm>
      </Sheet>
    </>
  );
}

/** Drop an Excel or CSV file: the first row names the columns, the values decide their types. */
export function ImportSheet() {
  const { t } = useI18n();
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const load = async (file: File | undefined) => {
    if (!file || state) return;
    setError(null);
    if (!/\.(xlsx|csv|tsv|txt)$/i.test(file.name)) return setError(t("sh.badFile"));
    setState({ done: 0, total: 0 });
    try {
      const grid = await readSpreadsheet(file).catch(() => {
        // What the parser says about zip entries helps nobody here.
        throw new Error(t("sh.badFile"));
      });
      const { columns, rows, dropped } = importGrid(grid, newColumnId, (index) => `${t("md.column")} ${index}`);
      if (columns.length === 0) throw new Error(t("sh.emptyFile"));
      if (dropped > 0) throw new Error(t("sh.tooManyRows", { count: MAX_ROWS }));
      const created = await api<{ sheet: SheetRecord }>("/api/sheets", { method: "POST", body: { title: file.name.replace(/\.\w+$/, "").slice(0, 120).padEnd(2, "."), columns } });
      if (!created.ok) throw new Error(created.error);
      const url = `/api/sheets/${created.data.sheet.id}`;
      for (let at = 0; at < rows.length; at += ROWS_PER_REQUEST) {
        setState({ done: at, total: rows.length });
        const sent = await api(`${url}/rows`, { method: "POST", body: { rows: rows.slice(at, at + ROWS_PER_REQUEST) } });
        if (!sent.ok) {
          // Half a table is worse than none: nobody would notice what is missing.
          await api(url, { method: "DELETE" });
          throw new Error(sent.error);
        }
      }
      router.push(`/sheets/${created.data.sheet.id}`);
    } catch (problem) {
      setError(problem instanceof Error && problem.message ? problem.message : t("sh.badFile"));
      setState(null);
    }
  };

  return (
    <div
      className={cn("dropzone", over && "is-over")}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        void load(event.dataTransfer.files[0]);
      }}
    >
      <FileSpreadsheet size={26} className="shrink-0 text-accent" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">{t("sh.import")}</p>
        <p className="text-[13.5px] text-muted">{state ? t("sh.importing", { done: state.done, total: state.total }) : t("sh.importHint")}</p>
        <ErrorNote className="mt-2">{error}</ErrorNote>
      </div>
      <button type="button" className="btn btn-ghost" disabled={state !== null} onClick={() => picker.current?.click()}>
        {state ? <Loader2 size={15} className="animate-spin" /> : null} {t("sh.choose")}
      </button>
      <input
        ref={picker}
        type="file"
        hidden
        accept=".xlsx,.csv,.tsv"
        onChange={(event) => {
          void load(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </div>
  );
}
