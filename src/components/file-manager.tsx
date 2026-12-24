"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Upload } from "lucide-react";
import { ActionButton, ErrorNote, useToast } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { CopyButton } from "@/components/secret";
import { uploadFile } from "@/lib/client";
import { cn } from "@/lib/utils";

export function FileDrop() {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [left, setLeft] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const send = async (files: File[]) => {
    if (files.length === 0) return;
    setErrors([]);
    setLeft(files.length);
    let sent = 0;
    for (const file of files) {
      const result = await uploadFile(file, true);
      if (result.ok) sent += 1;
      else setErrors((list) => [...list, `${file.name}: ${result.error}`]);
      setLeft((count) => count - 1);
    }
    if (sent > 0) toast(t("fl.uploaded", { count: sent }));
    router.refresh();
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
        void send([...event.dataTransfer.files]);
      }}
    >
      <Upload size={24} className="shrink-0 text-accent" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">{t("fl.drop")}</p>
        <p className="text-[13.5px] text-muted">{t("fl.dropHint")}</p>
        {errors.map((error) => (
          <ErrorNote key={error} className="mt-2">
            {error}
          </ErrorNote>
        ))}
      </div>
      <button type="button" className="btn btn-primary" disabled={left > 0} onClick={() => picker.current?.click()}>
        {left > 0 ? <Loader2 size={15} className="animate-spin" /> : null} {t("sh.choose")}
      </button>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          void send([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
    </div>
  );
}

/** The ready-made markup to place a file into a note, a guide or a runbook. */
export function FileActions({ url, name, image, canDelete }: { url: string; name: string; image: boolean; canDelete: boolean }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-1.5">
      <CopyButton text={`${image ? "!" : ""}[${name.replace(/[[\]()]/g, " ").trim()}](${url})`} />
      {canDelete ? (
        <ActionButton url={url} method="DELETE" confirm={t("common.deleteAsk")} toast={t("common.deleted")}>
          {t("common.delete")}
        </ActionButton>
      ) : null}
    </div>
  );
}
