"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useToast } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { copyText } from "@/lib/client";
import { cn } from "@/lib/utils";

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={cn("btn btn-ghost btn-sm shrink-0", className)}
      onClick={() => {
        void copyText(text).then((ok) => {
          if (!ok) return toast(t("common.copyFailed"));
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        });
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />} {t(copied ? "common.copied" : "common.copy")}
    </button>
  );
}

/** A value the server shows once and cannot show again. */
export function SecretOnce({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  return (
    <div className="rounded-control border-2 border-solar bg-solar/12 p-3.5">
      <p className="label">{label}</p>
      <div className="mt-1.5 flex items-start gap-2">
        <code className="flex-1 break-all font-mono text-[14px]">{value}</code>
        <CopyButton text={value} />
      </div>
      <p className="mt-2 text-[13.5px]">{t("common.shownOnce")}</p>
    </div>
  );
}

export function CodeBlock({ children }: { children: string }) {
  return (
    <div className="relative rounded-control bg-code text-code-ink">
      <pre className="overflow-x-auto p-3.5 pr-24 font-mono text-[13px] leading-relaxed">{children}</pre>
      <CopyButton text={children} className="absolute right-2 top-2 border-code-line bg-code-raise text-code-ink hover:bg-code" />
    </div>
  );
}
