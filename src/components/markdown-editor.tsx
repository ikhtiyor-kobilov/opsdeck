"use client";

import { useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import { Bold, Code, Heading2, ImagePlus, Link2, List, ListChecks, Loader2, Paperclip, Quote, Table2 } from "lucide-react";
import { ErrorNote } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { pictureSize, uploadFile } from "@/lib/client";
import { calloutLabels, renderMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  /** CSS height of the smallest box. */
  minHeight?: number;
  autoFocus?: boolean;
  required?: boolean;
  maxLength?: number;
  /** Code-like font, for texts that are mostly commands. */
  mono?: boolean;
  onSubmit?: () => void;
  className?: string;
};

const TOOLS = [
  { tool: "heading", icon: Heading2, label: "md.heading" },
  { tool: "bold", icon: Bold, label: "md.bold" },
  { tool: "step", icon: ListChecks, label: "md.step" },
  { tool: "list", icon: List, label: "md.list" },
  { tool: "warning", icon: Quote, label: "md.warning" },
  { tool: "code", icon: Code, label: "md.code" },
  { tool: "table", icon: Table2, label: "md.table" },
  { tool: "link", icon: Link2, label: "md.link" },
] as const;
type Tool = (typeof TOOLS)[number]["tool"];

/** Typing through the browser keeps Ctrl+Z working; setting the value would not. */
function typeInto(area: HTMLTextAreaElement, text: string, from = area.selectionStart, to = area.selectionEnd) {
  area.focus();
  area.setSelectionRange(from, to);
  if (!document.execCommand("insertText", false, text)) {
    area.setRangeText(text, from, to, "end");
    area.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

/**
 * A plain textarea with help around it: buttons for the markup, pictures and
 * files by paste, drop or button, lists that continue themselves, and a preview.
 */
export function MarkdownEditor({ value, onChange, label, placeholder, minHeight = 220, autoFocus, required, maxLength, mono, onSubmit, className }: Props) {
  const { t } = useI18n();
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const html = useMemo(() => (preview ? renderMarkdown(value, calloutLabels(t)) : ""), [preview, value, t]);

  const attach = async (files: File[]) => {
    if (files.length === 0) return;
    setError(null);
    setUploading((count) => count + files.length);
    for (const file of files) {
      const result = await uploadFile(file);
      setUploading((count) => count - 1);
      if (!result.ok) {
        setError(`${file.name}: ${result.error}`);
        continue;
      }
      const { name, url, mimeType } = result.data.file;
      const text = name.replace(/[[\]()]/g, " ").trim();
      if (area.current) typeInto(area.current, mimeType.startsWith("image/") ? `![${text}](${url}${await pictureSize(file)})\n` : `[${text}](${url})\n`);
    }
  };

  const around = (before: string, after = before) => {
    const box = area.current;
    if (!box) return;
    const { selectionStart: from, selectionEnd: to } = box;
    const chosen = value.slice(from, to);
    typeInto(box, `${before}${chosen}${after}`);
    if (!chosen) box.setSelectionRange(from + before.length, from + before.length);
  };
  const eachLine = (prefix: string) => {
    const box = area.current;
    if (!box) return;
    const from = value.lastIndexOf("\n", box.selectionStart - 1) + 1;
    const to = box.selectionEnd;
    typeInto(box, value.slice(from, to).split("\n").map((line) => `${prefix}${line}`).join("\n"), from, to);
  };
  const block = (text: string) => {
    const box = area.current;
    if (!box) return;
    const fresh = box.selectionStart === 0 || value[box.selectionStart - 1] === "\n";
    typeInto(box, `${fresh ? "" : "\n"}${text}\n`);
  };

  const code = () => {
    const box = area.current;
    const chosen = box ? value.slice(box.selectionStart, box.selectionEnd) : "";
    if (chosen && !chosen.includes("\n")) around("`");
    else around("```bash\n", "\n```");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const box = event.currentTarget;
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && onSubmit) {
      event.preventDefault();
      onSubmit();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
      event.preventDefault();
      around("**");
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || box.selectionStart !== box.selectionEnd) return;
    const from = value.lastIndexOf("\n", box.selectionStart - 1) + 1;
    const line = value.slice(from, box.selectionStart);
    const item = /^(\s*)([-*+]|(\d+)[.)])\s+(\[[ xX]\]\s+)?/.exec(line);
    if (!item) return;
    event.preventDefault();
    // Enter on an empty item ends the list.
    if (line.length === item[0].length) typeInto(box, "", from, box.selectionStart);
    else typeInto(box, `\n${item[1]}${item[3] ? `${Number(item[3]) + 1}.` : item[2]} ${item[4] ? "[ ] " : ""}`);
  };

  const filesOf = (data: DataTransfer) => [...data.files];
  const apply = (tool: Tool) => {
    if (tool === "heading") eachLine("## ");
    else if (tool === "bold") around("**");
    else if (tool === "step") eachLine("- [ ] ");
    else if (tool === "list") eachLine("- ");
    else if (tool === "warning") block("> [!WARNING] ");
    else if (tool === "code") code();
    else if (tool === "table") block(`| ${t("md.column")} 1 | ${t("md.column")} 2 |\n| --- | --- |\n|  |  |`);
    else around("[", "](https://)");
  };

  return (
    <div className={cn("md-editor", className)} data-over={over}>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5 border-b border-line px-2 py-1.5">
        <div role="toolbar" aria-label={t("md.toolbar")} className="flex flex-1 flex-wrap items-center gap-0.5">
          {preview
            ? null
            : TOOLS.map(({ tool, icon: Icon, label: name }) => (
                <button key={tool} type="button" title={t(name)} aria-label={t(name)} onClick={() => apply(tool)} className="tool">
                  <Icon size={16} />
                </button>
              ))}
          {preview ? null : (
            <button type="button" title={t("md.attachHint")} onClick={() => picker.current?.click()} disabled={uploading > 0} className="tool w-auto gap-1.5 px-2 text-[13px] font-semibold">
              {uploading > 0 ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} <span className="max-sm:sr-only">{t("md.attach")}</span>
            </button>
          )}
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            onChange={(event) => {
              void attach([...(event.target.files ?? [])]);
              event.target.value = "";
            }}
          />
        </div>
        <button type="button" aria-pressed={preview} onClick={() => setPreview(!preview)} className="tool w-auto px-2.5 text-[13px] font-semibold">
          {t(preview ? "md.write" : "rb.preview")}
        </button>
      </div>
      {preview ? (
        value.trim() ? (
          <div className="md px-4 py-3.5" style={{ minHeight }} dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <p className="px-4 py-3.5 text-[14px] text-muted" style={{ minHeight }}>
            {t("md.empty")}
          </p>
        )
      ) : (
        <textarea
          ref={area}
          aria-label={label}
          placeholder={placeholder}
          autoFocus={autoFocus}
          required={required}
          maxLength={maxLength}
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={(event: ClipboardEvent) => {
            const files = filesOf(event.clipboardData);
            // Excel puts a picture of the cells next to their text; the text is what is meant.
            if (files.length === 0 || event.clipboardData.types.includes("text/plain")) return;
            event.preventDefault();
            void attach(files);
          }}
          onDragOver={(event: DragEvent) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event: DragEvent) => {
            setOver(false);
            const files = filesOf(event.dataTransfer);
            if (files.length === 0) return;
            event.preventDefault();
            void attach(files);
          }}
          className={cn("field-sizing-content block max-h-[72vh] w-full resize-y bg-transparent px-4 py-3.5 leading-relaxed outline-none placeholder:text-faint", mono ? "font-mono text-[14px]" : "text-[15px]")}
          style={{ minHeight }}
        />
      )}
      {error ? <ErrorNote className="m-2">{error}</ErrorNote> : null}
      {preview ? null : (
        <p className="flex items-center gap-1.5 border-t border-line px-3 py-1.5 text-[12.5px] text-muted max-sm:hidden">
          <Paperclip size={13} aria-hidden /> {t("md.pasteHint")}
        </p>
      )}
    </div>
  );
}
