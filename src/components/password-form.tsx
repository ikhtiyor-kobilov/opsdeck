"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { ErrorNote, Field, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";

const RULES = [
  ["pw.length", (value: string) => value.length >= 10],
  ["pw.upper", (value: string) => /[A-Z]/.test(value)],
  ["pw.lower", (value: string) => /[a-z]/.test(value)],
  ["pw.digit", (value: string) => /[0-9]/.test(value)],
] as const;

export function PasswordForm({ onDone }: { onDone?: () => void }) {
  const { t } = useI18n();
  const { run, pending, error, setError } = useAction();
  const [form, setForm] = useState({ current: "", next: "", repeat: "" });
  const input = (key: keyof typeof form, autoComplete: string) => <input required type="password" autoComplete={autoComplete} className="input" value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />;
  return (
    <form
      className="space-y-4 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (form.next !== form.repeat) {
          setError(t("pw.mismatch"));
          return;
        }
        void run(
          "/api/auth/password",
          { method: "PATCH", body: { currentPassword: form.current, newPassword: form.next } },
          {
            toast: t("pw.changed"),
            then: () => {
              setForm({ current: "", next: "", repeat: "" });
              onDone?.();
            },
          },
        );
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t(onDone ? "pw.temporary" : "pw.current")}>{input("current", "current-password")}</Field>
        <Field label={t("pw.new")}>{input("next", "new-password")}</Field>
        <Field label={t("pw.repeat")}>{input("repeat", "new-password")}</Field>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13.5px]">
        {RULES.map(([key, passes]) => (
          <li key={key} className="flex items-center gap-2 text-muted">
            <span className={cn("lamp", passes(form.next) && "bg-safe")} /> {t(key)}
          </li>
        ))}
      </ul>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("pw.change")}
      </button>
    </form>
  );
}
