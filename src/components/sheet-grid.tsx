"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, Download, ImagePlus, Loader2, Pencil, Plus, Rows3, Search, Settings2, Trash2, Undo2 } from "lucide-react";
import { CheckField, ErrorNote, Field, Sheet, SheetForm, useAction, useToast } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { newColumnId } from "@/components/sheet-list";
import type { Sheet as SheetRecord } from "@/db/schema";
import { api, uploadFile } from "@/lib/client";
import { saveCsv, saveXlsx } from "@/lib/knowledge/excel";
import { cellText, COLUMN_TYPES, MAX_COLUMNS, parseDelimited, readCell, ROWS_PER_REQUEST, type CellValue, type ColumnType, type SheetCells, type SheetColumn } from "@/lib/knowledge/sheets";
import { cn } from "@/lib/utils";

type Row = { id: number; cells: SheetCells };
type Change = { id: number; cells: SheetCells };
type Spot = { row: number; col: number };

const ROW_HEIGHT = 40;
const NUMBER_WIDTH = 56;
const ADD_WIDTH = 52;
const WIDTHS: Record<ColumnType, number> = { text: 230, number: 130, date: 150, checkbox: 110, select: 160, link: 230, image: 130 };
const SPARE = 8;

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), Math.max(max, 0));

/* ---------------------------------------------------------------- cells */

function CellView({ column, value }: { column: SheetColumn; value: CellValue }) {
  const { t, locale } = useI18n();
  if (column.type === "checkbox") return <span className={cn("grid-check", value === true && "is-on")}>{value === true ? <Check size={13} strokeWidth={3} /> : null}</span>;
  if (value === null || value === "") return null;
  const text = cellText(value);
  if (column.type === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- served by our own API behind the session, next/image is off
      <img src={text} alt={t("sh.type.image")} loading="lazy" className="h-8 w-14 rounded-[5px] object-cover" />
    );
  }
  if (column.type === "link") {
    return (
      <a href={text} target="_blank" rel="noopener noreferrer" className="link truncate" tabIndex={-1}>
        {text.replace(/^(https?:\/\/|mailto:)/, "")}
      </a>
    );
  }
  if (column.type === "select") return <span className="chip bg-surface-2 text-ink">{text}</span>;
  if (column.type === "date") return <span className="figure text-[13.5px]">{text.split("-").reverse().join(".")}</span>;
  if (column.type === "number") return <span className="figure ml-auto text-[13.5px]">{Number(value).toLocaleString(locale === "en" ? "en-GB" : "ru-RU", { maximumFractionDigits: 10 })}</span>;
  return <span className="truncate">{text}</span>;
}

function CellInput({ column, start, onCommit, onCancel }: { column: SheetColumn; start: string; onCommit: (text: string, move: "down" | "right" | "left" | "stay") => void; onCancel: () => void }) {
  const [text, setText] = useState(start);
  const closed = useRef(false);
  const finish = (value: string, move: "down" | "right" | "left" | "stay") => {
    if (closed.current) return;
    closed.current = true;
    onCommit(value, move);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      closed.current = true;
      onCancel();
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      finish(text, "down");
    } else if (event.key === "Tab") {
      event.preventDefault();
      finish(text, event.shiftKey ? "left" : "right");
    }
  };
  const shared = { autoFocus: true, "aria-label": column.name, className: "grid-input", onKeyDown };
  if (column.type === "select") {
    return (
      <select {...shared} value={text} onBlur={() => finish(text, "stay")} onChange={(event) => finish(event.target.value, "stay")}>
        <option value="" />
        {column.options?.map((option) => <option key={option}>{option}</option>)}
      </select>
    );
  }
  return <input {...shared} type={column.type === "date" ? "date" : "text"} inputMode={column.type === "number" ? "decimal" : undefined} value={text} onChange={(event) => setText(event.target.value)} onBlur={() => finish(text, "stay")} />;
}

/** Picture field of the row form: large enough to see what it shows. */
function ImageField({ value, onChange }: { value: string; onChange: (url: string | null) => void }) {
  const { t } = useI18n();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const take = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const result = await uploadFile(file);
    setBusy(false);
    if (!result.ok) setError(result.error);
    else if (!result.data.file.mimeType.startsWith("image/")) setError(t("sh.notImage"));
    else {
      setError(null);
      onChange(result.data.file.url);
    }
  };
  return (
    <div
      tabIndex={0}
      role="group"
      aria-label={t("sh.imagePaste")}
      onPaste={(event) => {
        if (event.clipboardData.files.length === 0) return;
        event.preventDefault();
        void take(event.clipboardData.files[0]);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        void take(event.dataTransfer.files[0]);
      }}
      className="dropzone flex-col items-stretch"
    >
      {value ? (
        <a href={value} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- see CellView */}
          <img src={value} alt="" className="max-h-64 w-full rounded-control object-contain" />
        </a>
      ) : (
        <p className="text-[13.5px] text-muted">{t("sh.imagePaste")}</p>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => picker.current?.click()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={15} />} {t("sh.choose")}
        </button>
        {value ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>
            {t("common.delete")}
          </button>
        ) : null}
      </div>
      <ErrorNote>{error}</ErrorNote>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          void take(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- forms */

/** One row as a form: for long texts, pictures and phones, where a grid is hard to hit. */
function RowForm({ columns, cells, submit, onSave, onDelete }: { columns: SheetColumn[]; cells: SheetCells; submit: string; onSave: (cells: SheetCells) => Promise<string | null>; onDelete?: () => void }) {
  const { t } = useI18n();
  const [form, setForm] = useState<Record<string, CellValue>>(cells);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const next: SheetCells = {};
    for (const column of columns) {
      const value = readCell(column, form[column.id]);
      if (value === undefined) return setError(t("sh.badValue", { column: column.name }));
      if (value !== (cells[column.id] ?? null)) next[column.id] = value;
    }
    setPending(true);
    setError(await onSave(next));
    setPending(false);
  };
  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={submit}
      onSubmit={() => void save()}
      extra={
        onDelete ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onDelete}>
            <Trash2 size={14} /> {t("common.delete")}
          </button>
        ) : null
      }
    >
      {columns.map((column) => {
        const value = form[column.id] ?? null;
        const set = (next: CellValue) => setForm((current) => ({ ...current, [column.id]: next }));
        if (column.type === "checkbox") return <CheckField key={column.id} label={column.name} checked={value === true} onChange={set} />;
        if (column.type === "image") {
          return (
            <div key={column.id}>
              <p className="label mb-1">{column.name}</p>
              <ImageField value={cellText(value)} onChange={set} />
            </div>
          );
        }
        return (
          <Field key={column.id} label={column.name}>
            {column.type === "select" ? (
              <select className="input" value={cellText(value)} onChange={(event) => set(event.target.value || null)}>
                <option value="" />
                {column.options?.map((option) => <option key={option}>{option}</option>)}
              </select>
            ) : column.type === "text" ? (
              <textarea rows={2} maxLength={2000} className="input field-sizing-content" value={cellText(value)} onChange={(event) => set(event.target.value)} />
            ) : (
              <input type={column.type === "date" ? "date" : column.type === "link" ? "url" : "text"} inputMode={column.type === "number" ? "decimal" : undefined} className="input" value={cellText(value)} onChange={(event) => set(event.target.value)} />
            )}
          </Field>
        );
      })}
    </SheetForm>
  );
}

function ColumnForm({ column, index, count, onSave, onMove, onDelete }: { column: SheetColumn; index: number; count: number; onSave: (column: SheetColumn) => Promise<string | null>; onMove?: (by: -1 | 1) => void; onDelete?: () => void }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ name: column.name, type: column.type, options: (column.options ?? []).join("\n") });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const save = async () => {
    const options = [...new Set(form.options.split("\n").map((option) => option.trim()).filter(Boolean))];
    setPending(true);
    setError(await onSave({ id: column.id, name: form.name, type: form.type, ...(form.type === "select" ? { options } : {}) }));
    setPending(false);
  };
  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t("common.save")}
      onSubmit={() => void save()}
      extra={
        onDelete ? (
          <button type="button" className={cn("btn btn-sm", asking ? "btn-danger" : "btn-ghost")} onClick={() => (asking ? onDelete() : setAsking(true))}>
            <Trash2 size={14} /> {t(asking ? "sh.deleteColumnAsk" : "common.delete")}
          </button>
        ) : null
      }
    >
      <Field label={t("common.name")}>
        <input autoFocus required maxLength={80} className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
      </Field>
      <Field label={t("sh.type")} hint={t(`sh.type.${form.type}.hint`)}>
        <select className="input" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as ColumnType })}>
          {COLUMN_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`sh.type.${type}`)}
            </option>
          ))}
        </select>
      </Field>
      {form.type === "select" ? (
        <Field label={t("sh.options")} hint={t("sh.optionsHint")}>
          <textarea required rows={5} className="input" value={form.options} onChange={(event) => setForm({ ...form, options: event.target.value })} />
        </Field>
      ) : null}
      {onDelete && form.type !== column.type ? <p className="notice">{t("sh.retypeHint")}</p> : null}
      {onMove ? (
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost btn-sm" disabled={index === 0} onClick={() => onMove(-1)}>
            {t("sh.moveLeft")}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={index === count - 1} onClick={() => onMove(1)}>
            {t("sh.moveRight")}
          </button>
        </div>
      ) : null}
    </SheetForm>
  );
}

function SheetSettings({ sheet, canControl, onDone }: { sheet: SheetRecord; canControl: boolean; onDone: () => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [form, setForm] = useState({ title: sheet.title, description: sheet.description ?? "", team: sheet.visibility === "team" });
  const url = `/api/sheets/${sheet.id}`;
  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t("common.save")}
      onSubmit={() => void run(url, { method: "PATCH", body: { title: form.title, description: form.description, ...(canControl ? { visibility: form.team ? "team" : "private" } : {}) } }, { toast: t("common.saved"), then: onDone })}
      extra={
        canControl ? (
          <button type="button" className={cn("btn btn-sm", asking ? "btn-danger" : "btn-ghost")} onClick={() => (asking ? void run(url, { method: "DELETE" }, { then: () => router.push("/sheets") }) : setAsking(true))}>
            <Trash2 size={14} /> {t(asking ? "sh.deleteAsk" : "common.delete")}
          </button>
        ) : null
      }
    >
      <Field label={t("rb.field.title")}>
        <input required minLength={2} maxLength={120} className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
      </Field>
      <Field label={t("common.description")}>
        <input maxLength={400} className="input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
      </Field>
      <CheckField label={t("vis.shared")} hint={t("vis.sharedHint")} disabled={!canControl} checked={form.team} onChange={(team) => setForm({ ...form, team })} />
    </SheetForm>
  );
}

/* ----------------------------------------------------------------- grid */

/**
 * A table that is filled in the way Excel is: arrows move, typing overwrites,
 * Enter goes down, Tab goes right, whole ranges are copied and pasted. The last
 * row is always empty and becomes a real one once something is written in it.
 * Only the rows on screen are in the page, so thousands of them stay fast.
 */
export function SheetGrid({ sheet, rows: loaded, canEdit, canControl }: { sheet: SheetRecord; rows: Row[]; canEdit: boolean; canControl: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const gridId = useId();
  const url = `/api/sheets/${sheet.id}`;
  const [columns, setColumns] = useState(sheet.columns);
  const [rows, setRows] = useState<Row[]>(loaded);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ id: string; down: boolean } | null>(null);
  const [at, setAt] = useState<Spot>({ row: 0, col: 0 });
  const [anchor, setAnchor] = useState<Spot | null>(null);
  const [editing, setEditing] = useState<{ start: string } | null>(null);
  const [saving, setSaving] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<{ kind: "row"; id: number | null } | { kind: "column"; id: string | null } | { kind: "sheet" } | null>(null);
  const [scroll, setScroll] = useState({ top: 0, height: 640 });
  const box = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const undo = useRef<Change[][]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // A new row is on screen at once, under a negative number until the server has
  // given it a real one. Otherwise the second cell of a fast typist, or an undo,
  // would not know which row it belongs to.
  const numbered = useRef(new Map<number, number>());
  const spareId = useRef(-1);
  const realId = (id: number) => numbered.current.get(id) ?? id;

  // Rows written by other people arrive with a refresh of the page. While
  // something of ours is on its way or a form is open, our copy stays, and so it
  // does when the page was rendered before our last change was stored.
  const [savedAt, setSavedAt] = useState(0);
  const [seen, setSeen] = useState(loaded);
  if (seen !== loaded && saving === 0 && !editing && !panel && new Date(sheet.updatedAt).getTime() >= savedAt) {
    setSeen(loaded);
    setRows(loaded);
    setColumns(sheet.columns);
  }

  const view = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle ? rows.filter((row) => columns.some((column) => cellText(row.cells[column.id]).toLowerCase().includes(needle))) : rows;
    if (!sort) return list;
    const value = (row: Row) => row.cells[sort.id] ?? null;
    return [...list].sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
      return sort.down ? -order : order;
    });
  }, [rows, columns, query, sort]);

  const lines = view.length + (canEdit ? 1 : 0);
  const range = useMemo(() => {
    const other = anchor ?? at;
    return { top: Math.min(at.row, other.row), bottom: Math.max(at.row, other.row), left: Math.min(at.col, other.col), right: Math.max(at.col, other.col) };
  }, [at, anchor]);
  const template = `${NUMBER_WIDTH}px ${columns.map((column) => `${WIDTHS[column.type]}px`).join(" ")}${canEdit ? ` ${ADD_WIDTH}px` : ""}`;
  const width = NUMBER_WIDTH + columns.reduce((sum, column) => sum + WIDTHS[column.type], 0) + (canEdit ? ADD_WIDTH : 0);

  /* ------------------------------------------------------------- saving */

  const enqueue = useCallback(
    <T,>(job: () => Promise<T>): Promise<T> => {
      setSaving((count) => count + 1);
      const next = queue.current.then(job).finally(() => setSaving((count) => count - 1));
      queue.current = next.catch(() => {});
      return next;
    },
    [],
  );

  const inParts = async <T,>(items: T[], request: (part: T[]) => ReturnType<typeof api<{ rows?: Row[]; updatedAt: string }>>, onSent?: (part: T[], rows: Row[]) => void) => {
    for (let from = 0; from < items.length; from += ROWS_PER_REQUEST) {
      const part = items.slice(from, from + ROWS_PER_REQUEST);
      const result = await request(part);
      if (!result.ok) {
        setError(result.error);
        // What is on screen no longer matches the server: show the truth again.
        router.refresh();
        return items.slice(from);
      }
      setSavedAt(new Date(result.data.updatedAt).getTime());
      onSent?.(part, result.data.rows ?? []);
    }
    return null;
  };

  const change = (changes: Change[], remember = true) => {
    if (changes.length === 0) return;
    setError(null);
    const byId = new Map(changes.map((item) => [realId(item.id), item.cells]));
    if (remember) {
      const before = rows.filter((row) => byId.has(realId(row.id))).map((row) => ({ id: row.id, cells: Object.fromEntries(Object.keys(byId.get(realId(row.id))!).map((key) => [key, row.cells[key] ?? null])) }));
      undo.current = [...undo.current.slice(-49), before];
    }
    setRows((list) => list.map((row) => (byId.has(realId(row.id)) ? { ...row, cells: { ...row.cells, ...byId.get(realId(row.id)) } } : row)));
    // By the time this runs, the rows before it in the queue have their numbers. One that was refused never gets any.
    void enqueue(() => inParts(changes.map(({ id, cells }) => ({ id: realId(id), cells })).filter(({ id }) => id > 0), (part) => api(`${url}/rows`, { method: "PATCH", body: { changes: part } })));
  };
  /** Resolves to false when not every row was accepted. */
  const add = (cells: SheetCells[]): Promise<boolean> => {
    if (cells.length === 0) return Promise.resolve(true);
    const fresh = cells.map((item) => ({ id: spareId.current--, cells: item }));
    setRows((list) => [...list, ...fresh]);
    return enqueue(async () => {
      const refused = await inParts(
        fresh,
        (part) => api(`${url}/rows`, { method: "POST", body: { rows: part.map((row) => row.cells) } }),
        (part, saved) => part.forEach((row, index) => numbered.current.set(row.id, saved[index]!.id)),
      );
      if (!refused) return true;
      const lost = new Set(refused.map((row) => row.id));
      setRows((list) => list.filter((row) => !lost.has(row.id)));
      return false;
    });
  };
  const remove = (ids: number[]) => {
    const gone = new Set(ids);
    setRows((list) => list.filter((row) => !gone.has(row.id)));
    setAnchor(null);
    void enqueue(() => inParts(ids.map(realId).filter((id) => id > 0), (part) => api(`${url}/rows`, { method: "DELETE", body: { ids: part } })));
  };

  const saveColumns = async (next: SheetColumn[]): Promise<string | null> => {
    const result = await enqueue(() => api<{ sheet: SheetRecord }>(url, { method: "PATCH", body: { columns: next } }));
    if (!result.ok) return result.error;
    setColumns(result.data.sheet.columns);
    setSavedAt(new Date(result.data.sheet.updatedAt).getTime());
    undo.current = [];
    setPanel(null);
    // A new type may have changed values on the server.
    router.refresh();
    return null;
  };

  /* ---------------------------------------------------------- selection */

  const reveal = ({ row, col }: Spot) => {
    const area = box.current;
    if (!area) return;
    const top = row * ROW_HEIGHT;
    const visible = area.clientHeight - ROW_HEIGHT;
    if (top < area.scrollTop) area.scrollTop = top;
    else if (top + ROW_HEIGHT > area.scrollTop + visible) area.scrollTop = top + ROW_HEIGHT - visible;
    const left = columns.slice(0, col).reduce((sum, column) => sum + WIDTHS[column.type], 0);
    const cellWidth = columns[col] ? WIDTHS[columns[col].type] : 0;
    if (left < area.scrollLeft) area.scrollLeft = left;
    else if (left + cellWidth > area.scrollLeft + area.clientWidth - NUMBER_WIDTH) area.scrollLeft = left + cellWidth - area.clientWidth + NUMBER_WIDTH;
  };
  const go = (row: number, col: number, extend = false, count = lines) => {
    const next = { row: clamp(row, count - 1), col: clamp(col, columns.length - 1) };
    setAnchor(extend ? (anchor ?? at) : null);
    setAt(next);
    reveal(next);
  };
  const cellId = (row: number, col: number) => `${gridId}-${row}-${col}`;

  const write = (spot: Spot, value: CellValue) => {
    const column = columns[spot.col]!;
    const row = view[spot.row];
    if (row) {
      if ((row.cells[column.id] ?? null) !== value) change([{ id: row.id, cells: { [column.id]: value } }]);
    } else if (value !== null && value !== false) void add([{ [column.id]: value }]);
  };

  const open = (start?: string) => {
    const column = columns[at.col];
    if (!column || !canEdit) return;
    const value = view[at.row]?.cells[column.id] ?? null;
    if (column.type === "checkbox") write(at, value !== true);
    else if (column.type === "image") {
      if (value) setPanel({ kind: "row", id: view[at.row]!.id });
      else picker.current?.click();
    } else setEditing({ start: start ?? cellText(value) });
  };

  const commit = (text: string, move: "down" | "right" | "left" | "stay") => {
    setEditing(null);
    const value = readCell(columns[at.col]!, text);
    if (value === undefined) setError(t("sh.badValue", { column: columns[at.col]!.name }));
    else {
      setError(null);
      write(at, value);
    }
    // Writing in the empty last line has just made room for one more.
    const grown = at.row === view.length && value !== undefined && value !== null ? lines + 1 : lines;
    if (move === "down") go(at.row + 1, at.col, false, grown);
    if (move === "right") go(at.row, at.col + 1);
    if (move === "left") go(at.row, at.col - 1);
    if (move !== "stay") box.current?.focus({ preventScroll: true });
  };

  const clear = () => {
    const chosen = columns.slice(range.left, range.right + 1);
    change(view.slice(range.top, range.bottom + 1).map((row) => ({ id: row.id, cells: Object.fromEntries(chosen.map((column) => [column.id, null])) })));
  };

  const paste = (text: string) => {
    const grid = parseDelimited(text);
    const changes: Change[] = [];
    const fresh: SheetCells[] = [];
    let refused = 0;
    // One copied cell fills the whole selection, as in Excel.
    const single = grid.length === 1 && grid[0]!.length === 1;
    const height = single ? range.bottom - range.top + 1 : grid.length;
    for (let y = 0; y < height; y++) {
      const cells: SheetCells = {};
      const span = single ? range.right - range.left + 1 : grid[y]!.length;
      for (let x = 0; x < span; x++) {
        const column = columns[range.left + x];
        if (!column) break;
        const value = readCell(column, single ? grid[0]![0] : grid[y]![x]);
        if (value === undefined) refused += 1;
        else cells[column.id] = value;
      }
      const row = view[range.top + y];
      if (row) changes.push({ id: row.id, cells });
      else if (Object.values(cells).some((value) => value !== null)) fresh.push(cells);
    }
    change(changes.filter((item) => Object.keys(item.cells).length > 0));
    void add(fresh);
    if (refused > 0) setError(t("sh.refused", { count: refused }));
    else toast(t("sh.pasted", { count: height }));
  };

  const putImage = async (file: File | undefined) => {
    if (!file) return;
    const spot = at;
    setSaving((count) => count + 1);
    const result = await uploadFile(file);
    setSaving((count) => count - 1);
    if (!result.ok) setError(result.error);
    else if (!result.data.file.mimeType.startsWith("image/")) setError(t("sh.notImage"));
    else write(spot, result.data.file.url);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (editing || event.target !== event.currentTarget) return;
    const { key, shiftKey } = event;
    const command = event.ctrlKey || event.metaKey;
    const page = Math.max(1, Math.floor(scroll.height / ROW_HEIGHT) - 2);
    const moves: Record<string, () => void> = {
      ArrowDown: () => go(command ? lines - 1 : at.row + 1, at.col, shiftKey),
      ArrowUp: () => go(command ? 0 : at.row - 1, at.col, shiftKey),
      ArrowRight: () => go(at.row, command ? columns.length - 1 : at.col + 1, shiftKey),
      ArrowLeft: () => go(at.row, command ? 0 : at.col - 1, shiftKey),
      PageDown: () => go(at.row + page, at.col, shiftKey),
      PageUp: () => go(at.row - page, at.col, shiftKey),
      Home: () => go(command ? 0 : at.row, 0, shiftKey),
      End: () => go(command ? lines - 1 : at.row, columns.length - 1, shiftKey),
      Enter: () => open(),
      F2: () => open(),
      Escape: () => setAnchor(null),
    };
    if (moves[key]) {
      event.preventDefault();
      moves[key]();
    } else if (!canEdit) return;
    else if (key === "Delete" || key === "Backspace") {
      event.preventDefault();
      clear();
    } else if (command && key.toLowerCase() === "z") {
      event.preventDefault();
      change(undo.current.pop() ?? [], false);
    } else if (key === " " && columns[at.col]?.type === "checkbox") {
      event.preventDefault();
      open();
    } else if (key.length === 1 && !command && !event.altKey) {
      const type = columns[at.col]?.type;
      if (type === "image" || type === "checkbox") return;
      event.preventDefault();
      open(type === "select" || type === "date" ? undefined : key);
    }
  };

  /* ------------------------------------------------------------ drawing */

  useEffect(() => {
    const area = box.current;
    if (!area) return;
    const measure = () => setScroll({ top: area.scrollTop, height: area.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  const first = Math.max(0, Math.floor(scroll.top / ROW_HEIGHT) - SPARE);
  const last = Math.min(lines, Math.ceil((scroll.top + scroll.height) / ROW_HEIGHT) + SPARE);
  const picked = canEdit && anchor ? view.slice(range.top, range.bottom + 1) : [];
  const editedRow = panel?.kind === "row" ? rows.find((row) => row.id === panel.id) : undefined;
  const editedColumn = panel?.kind === "column" ? columns.findIndex((column) => column.id === panel.id) : -1;
  const numbers = columns.filter((column) => column.type === "number");
  const status: ReactNode = saving > 0 ? <><Loader2 size={14} className="animate-spin" /> {t("note.state.saving")}</> : <><Check size={14} /> {t("note.state.saved")}</>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" className="input pl-9" placeholder={t("sh.search")} aria-label={t("sh.search")} value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {canEdit ? (
          <button type="button" className="btn btn-primary" onClick={() => setPanel({ kind: "row", id: null })} disabled={columns.length === 0}>
            <Rows3 size={16} /> {t("sh.addRow")}
          </button>
        ) : null}
        <button type="button" className="btn btn-ghost" onClick={() => void saveXlsx(sheet.title, columns, view.map((row) => row.cells)).catch(() => setError(t("sh.exportFailed")))}>
          <Download size={16} /> Excel
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => saveCsv(sheet.title, columns, view.map((row) => row.cells))}>
          CSV
        </button>
        {canEdit ? (
          <button type="button" className="btn btn-ghost px-3" aria-label={t("sh.settings")} title={t("sh.settings")} onClick={() => setPanel({ kind: "sheet" })}>
            <Settings2 size={16} />
          </button>
        ) : null}
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="panel overflow-hidden">
        <div
          ref={box}
          role="grid"
          tabIndex={0}
          aria-label={sheet.title}
          aria-rowcount={lines + 1}
          aria-colcount={columns.length + 1}
          aria-multiselectable
          aria-readonly={!canEdit}
          aria-activedescendant={columns.length > 0 && lines > 0 ? cellId(at.row, at.col) : undefined}
          onKeyDown={onKeyDown}
          onScroll={(event) => setScroll({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight })}
          onCopy={(event) => {
            if (editing || event.target !== event.currentTarget) return;
            event.preventDefault();
            const quote = (text: string) => (/[\t\n"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
            event.clipboardData.setData("text/plain", view.slice(range.top, range.bottom + 1).map((row) => columns.slice(range.left, range.right + 1).map((column) => quote(cellText(row.cells[column.id]))).join("\t")).join("\n"));
          }}
          onPaste={(event) => {
            if (editing || !canEdit || event.target !== event.currentTarget) return;
            event.preventDefault();
            const text = event.clipboardData.getData("text/plain");
            if (columns[at.col]?.type === "image" && event.clipboardData.files.length > 0) void putImage(event.clipboardData.files[0]);
            else if (text) paste(text);
          }}
          className="sheet-grid"
        >
          <div style={{ width, minWidth: "100%", height: (lines + 1) * ROW_HEIGHT, position: "relative" }}>
            <div role="row" aria-rowindex={1} className="sheet-head" style={{ gridTemplateColumns: template }}>
              <span role="columnheader" className="sheet-number" aria-label={t("sh.rowNumber")} />
              {columns.map((column) => {
                const sorted = sort?.id === column.id;
                return (
                  <span key={column.id} role="columnheader" aria-sort={sorted ? (sort.down ? "descending" : "ascending") : "none"} className="group/head">
                    <button type="button" tabIndex={-1} title={t("sh.sort")} onClick={() => setSort(!sorted ? { id: column.id, down: false } : sort.down ? null : { id: column.id, down: true })} className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch text-left">
                      <span className="truncate">{column.name}</span>
                      {sorted ? sort.down ? <ArrowDown size={13} className="shrink-0 text-accent" /> : <ArrowUp size={13} className="shrink-0 text-accent" /> : null}
                    </button>
                    {canEdit ? (
                      <button type="button" aria-label={`${t("sh.column")}: ${column.name}`} title={t("sh.column")} onClick={() => setPanel({ kind: "column", id: column.id })} className="tool size-8">
                        <Pencil size={13} />
                      </button>
                    ) : null}
                  </span>
                );
              })}
              {canEdit ? (
                <span role="columnheader">
                  <button type="button" disabled={columns.length >= MAX_COLUMNS} aria-label={t("sh.addColumn")} title={t("sh.addColumn")} onClick={() => setPanel({ kind: "column", id: null })} className="tool size-8">
                    <Plus size={16} />
                  </button>
                </span>
              ) : null}
            </div>
            {Array.from({ length: Math.max(last - first, 0) }, (_, offset) => {
              const index = first + offset;
              const row = view[index];
              return (
                <div key={row?.id ?? "new"} role="row" aria-rowindex={index + 2} data-new={!row} className="sheet-row" style={{ gridTemplateColumns: template, top: (index + 1) * ROW_HEIGHT } as CSSProperties}>
                  <span role="rowheader" className="sheet-number">
                    {row ? (
                      <button type="button" tabIndex={-1} title={t("sh.openRow")} aria-label={`${t("sh.openRow")}: ${index + 1}`} onClick={() => (canEdit ? setPanel({ kind: "row", id: row.id }) : undefined)} className="figure size-full">
                        {index + 1}
                      </button>
                    ) : (
                      <Plus size={14} aria-hidden />
                    )}
                  </span>
                  {columns.map((column, col) => {
                    const here = at.row === index && at.col === col;
                    const inside = index >= range.top && index <= range.bottom && col >= range.left && col <= range.right;
                    return (
                      <span
                        key={column.id}
                        id={cellId(index, col)}
                        role="gridcell"
                        aria-colindex={col + 2}
                        aria-selected={inside}
                        data-here={here}
                        data-inside={inside && anchor !== null}
                        onMouseDown={(event) => {
                          if (here && editing) return;
                          // The grid itself keeps the focus; that is what the arrows listen to.
                          if (!(event.target as HTMLElement).closest("a")) event.preventDefault();
                          box.current?.focus({ preventScroll: true });
                          go(index, col, event.shiftKey);
                        }}
                        onClick={() => {
                          if (canEdit && column.type === "checkbox" && !editing) write({ row: index, col }, row?.cells[column.id] !== true);
                        }}
                        onDoubleClick={() => column.type !== "checkbox" && open()}
                      >
                        {here && editing ? <CellInput column={column} start={editing.start} onCommit={commit} onCancel={() => { setEditing(null); box.current?.focus({ preventScroll: true }); }} /> : <CellView column={column} value={row?.cells[column.id] ?? null} />}
                      </span>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-2 text-[13px] text-muted">
          <span>{t("sh.rows", { count: view.length })}</span>
          {numbers.slice(0, 3).map((column) => (
            <span key={column.id}>
              {t("sh.sum", { column: column.name })} <span className="figure text-ink">{Number(view.reduce((sum, row) => sum + Number(row.cells[column.id] ?? 0), 0).toPrecision(12)).toLocaleString("ru-RU")}</span>
            </span>
          ))}
          {picked.length > 0 ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(picked.map((row) => row.id))}>
              <Trash2 size={14} /> {t("sh.deleteRows", { count: picked.length })}
            </button>
          ) : null}
          {canEdit ? (
            <>
              <span className="ml-auto inline-flex items-center gap-1.5" role="status">
                {status}
              </span>
              <button type="button" className="tool size-8" title={`${t("sh.undo")} (Ctrl Z)`} aria-label={t("sh.undo")} onClick={() => change(undo.current.pop() ?? [], false)}>
                <Undo2 size={15} />
              </button>
            </>
          ) : null}
        </div>
      </div>
      {canEdit ? <p className="text-[13px] text-muted max-sm:hidden">{t("sh.keysHint")}</p> : null}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          void putImage(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      <Sheet open={panel?.kind === "row"} onClose={() => setPanel(null)} title={t(editedRow ? "sh.openRow" : "sh.addRow")}>
        {panel?.kind === "row" ? (
          <RowForm
            key={panel.id ?? "new"}
            columns={columns}
            cells={editedRow?.cells ?? {}}
            submit={t(editedRow ? "common.save" : "common.add")}
            onSave={async (cells) => {
              if (editedRow) {
                if (Object.keys(cells).length > 0) change([{ id: editedRow.id, cells }]);
              } else {
                if (!Object.values(cells).some((value) => value !== null && value !== false)) return t("sh.emptyRow");
                if (!(await add([cells]))) return t("sh.notAdded");
              }
              setPanel(null);
              return null;
            }}
            onDelete={editedRow ? () => { remove([editedRow.id]); setPanel(null); } : undefined}
          />
        ) : null}
      </Sheet>
      <Sheet open={panel?.kind === "column"} onClose={() => setPanel(null)} title={t(editedColumn >= 0 ? "sh.column" : "sh.addColumn")}>
        {panel?.kind === "column" ? (
          <ColumnForm
            key={panel.id ?? "new"}
            column={columns[editedColumn] ?? { id: newColumnId(), name: "", type: "text" }}
            index={editedColumn}
            count={columns.length}
            onSave={(column) => saveColumns(editedColumn >= 0 ? columns.map((old) => (old.id === column.id ? column : old)) : [...columns, column])}
            onMove={
              editedColumn >= 0
                ? (by) => {
                    const next = [...columns];
                    [next[editedColumn], next[editedColumn + by]] = [next[editedColumn + by]!, next[editedColumn]!];
                    void saveColumns(next);
                  }
                : undefined
            }
            onDelete={editedColumn >= 0 ? () => void saveColumns(columns.filter((_, index) => index !== editedColumn)) : undefined}
          />
        ) : null}
      </Sheet>
      <Sheet open={panel?.kind === "sheet"} onClose={() => setPanel(null)} title={t("sh.settings")}>
        {panel?.kind === "sheet" ? <SheetSettings sheet={sheet} canControl={canControl} onDone={() => setPanel(null)} /> : null}
      </Sheet>
    </div>
  );
}
