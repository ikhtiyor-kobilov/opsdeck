"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, FileCode2, Loader2, Save, Sparkles } from "lucide-react";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/i18n-provider";

type ServiceOption = { id: number; name: string };

export type RunbookDraft = {
  id?: number;
  slug?: string;
  title: string;
  summary: string;
  body: string;
  category: string;
  tags: string[];
  status: "draft" | "published" | "deprecated";
  serviceId: number | null;
  estimatedMinutes: number;
};

const TEMPLATE = `## Symptoms
- Metric \`example_rate\` above threshold

## Triage checklist
- [ ] Acknowledge the alert and set incident severity
- [ ] Confirm blast radius
- [ ] Check dashboards

## Mitigation
\`\`\`bash
kubectl -n prod get pods
\`\`\`

## Verification
- [ ] Error rate back to baseline for 10 minutes
`;

function useT(){ const {t}=useI18n(); return t }

export function RunbookEditor({
  draft,
  services,
  canPublish,
}: {
  draft: RunbookDraft;
  services: ServiceOption[];
  canPublish: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [form, setForm] = useState<RunbookDraft>(draft);
  const [tags, setTags] = useState(draft.tags.join(", "));
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stepCount = useMemo(
    () => form.body.split("\n").filter((l) => /^\s*[-*+]\s+\[( |x|X)\]/.test(l)).length,
    [form.body],
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      ...form,
      tags: tags
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 10),
    };
    const result = form.id
      ? await api<{ runbook: { slug: string } }>(`/api/runbooks/${form.id}`, {
          method: "PATCH",
          body: payload,
        })
      : await api<{ runbook: { slug: string } }>("/api/runbooks", {
          method: "POST",
          body: payload,
        });

    if (!result.ok) {
      setError(result.error);
      setSaving(false);
      return;
    }
    router.push(`/runbooks/${result.data.runbook.slug}`);
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="panel p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="label mb-2 block">{t("rb.field.title")}</span>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="input"
                placeholder="Payment authorisation decline spike"
              />
            </label>
            <label className="sm:col-span-2">
              <span className="label mb-2 block">{t("rb.field.summary")}</span>
              <input
                value={form.summary}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
                className="input"
                placeholder="What this runbook resolves and when to use it"
              />
            </label>
            <label>
              <span className="label mb-2 block">{t("rb.field.category")}</span>
              <input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="input"
                list="runbook-categories"
              />
              <datalist id="runbook-categories">
                {["Operations", "Database", "Payments", "Messaging", "Platform", "Search", "Security"].map(
                  (c) => (
                    <option key={c} value={c} />
                  ),
                )}
              </datalist>
            </label>
            <label>
              <span className="label mb-2 block">{t("rb.field.estimate")}</span>
              <input
                type="number"
                min={1}
                max={600}
                value={form.estimatedMinutes}
                onChange={(e) => setForm({ ...form, estimatedMinutes: Number(e.target.value) })}
                className="input"
              />
            </label>
            <label className="sm:col-span-2">
              <span className="label mb-2 block">{t("rb.field.tags")}</span>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                className="input"
                placeholder="payments, psp, golden-signals"
              />
            </label>
          </div>
        </div>

        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <div className="flex items-center gap-2">
              <FileCode2 size={15} className="text-accent" />
              <span className="text-[14px] font-semibold">{t("rb.body")}</span>
              <span className="ml-1 font-mono text-[11px] text-faint">
                markdown · {stepCount} {t("rb.runnableSteps")}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setForm({ ...form, body: TEMPLATE })}
                className="btn btn-ghost btn-sm"
              >
                <Sparkles size={13} /> {t("rb.template")}
              </button>
              <button
                type="button"
                onClick={() => setPreview((p) => !p)}
                className={cn("btn btn-sm", preview ? "btn-primary" : "btn-ghost")}
              >
                <Eye size={13} /> {preview ? t("common.edit") : t("rb.preview")}
              </button>
            </div>
          </div>

          {preview ? (
            <div className="md max-h-[520px] overflow-y-auto px-5 py-4">
              <pre className="whitespace-pre-wrap font-mono text-[12.5px] leading-relaxed text-muted">
                {form.body || "Nothing to preview yet."}
              </pre>
            </div>
          ) : (
            <textarea
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              spellCheck={false}
              className="min-h-[520px] w-full resize-y bg-transparent px-5 py-4 font-mono text-[12.5px] leading-relaxed text-ink outline-none"
              placeholder="## Symptoms&#10;- [ ] First triage step"
            />
          )}
        </div>
      </div>

      <aside className="space-y-4">
        <div className="panel p-5">
          <p className="label mb-3">{t("rb.publishing")}</p>
          <div className="space-y-2">
            {(["draft", "published", "deprecated"] as const).map((status) => (
              <label
                key={status}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-[13px] transition",
                  form.status === status
                    ? "border-accent/40 bg-accent/10 text-ink"
                    : "border-line text-muted hover:border-line-strong",
                )}
              >
                <input
                  type="radio"
                  name="status"
                  className="sr-only"
                  checked={form.status === status}
                  onChange={() => setForm({ ...form, status })}
                  disabled={!canPublish && status !== "draft"}
                />
                <span className="size-2 rounded-full bg-accent" />
                <span className="font-medium capitalize">{status}</span>
              </label>
            ))}
          </div>
          {!canPublish ? (
            <p className="mt-3 text-[11px] text-faint">
              Your role can draft runbooks. An editor or admin must publish.
            </p>
          ) : null}
        </div>

        <div className="panel p-5">
          <p className="label mb-3">{t("rb.ownership")}</p>
          <label className="block">
            <span className="label mb-2 block">Service</span>
            <select
              value={form.serviceId ?? ""}
              onChange={(e) =>
                setForm({ ...form, serviceId: e.target.value ? Number(e.target.value) : null })
              }
              className="input"
            >
              <option value="">{t("inc.noneRunbook")}</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-3 text-[11px] leading-relaxed text-faint">
            Linking a service surfaces this runbook on its service page and in incident triage.
          </p>
        </div>

        <div className="panel space-y-3 p-5">
          <p className="label">{t("rb.cheatsheet")}</p>
          <ul className="space-y-1.5 font-mono text-[11px] text-muted">
            <li>{`## Section heading`}</li>
            <li>{`- [ ] Runnable checklist step`}</li>
            <li>{`- [x] Completed step`}</li>
            <li>{"`inline code`"}</li>
            <li>{"```bash fenced block ```"}</li>
            <li>{"| col | col | table rows"}</li>
            <li>{`> warning callout`}</li>
          </ul>
        </div>

        {error ? (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={saving} className="btn btn-primary w-full">
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          {form.id ? t("rb.saveNew") : t("rb.createBtn")}
        </button>
      </aside>
    </form>
  );
}
