import Link from "next/link";
import { TrackIcon } from "@/components/track";
import type { Translator } from "@/lib/i18n";
import type { listTemplates } from "@/lib/ops/runbook-templates";

export function TemplateCards({ title, templates, t }: { title: string; templates: ReturnType<typeof listTemplates>; t: Translator }) {
  return (
    <section>
      <h2 className="mb-2 text-[17px]">{title}</h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {templates.map((template) => (
          <li key={template.id}>
            <Link href={`/runbooks/new?template=${template.id}`} className="panel track-card" data-track={template.track}>
              <span className="flex items-start gap-2.5 text-[15.5px] font-semibold leading-snug">
                <TrackIcon track={template.track} className="mt-0.5" /> {template.title}
              </span>
              <span className="flex-1 text-[14px] text-muted">{template.summary}</span>
              <span className="text-[13px] text-muted">
                {t(`track.${template.track}`)}, ~{t("rb.minutes", { count: template.minutes })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
