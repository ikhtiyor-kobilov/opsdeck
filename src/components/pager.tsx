import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Translator } from "@/lib/i18n";

/** The page a list is on, from the address. */
export const pageOf = (value: string | undefined) => Math.min(Math.max(Math.trunc(Number(value)) || 1, 1), 10_000);

/** Earlier and later pages of a list; the filters in the address stay as they are. */
export function Pager({ path, params, page, hasNext, t }: { path: string; params: Record<string, string | undefined>; page: number; hasNext: boolean; t: Translator }) {
  if (page === 1 && !hasNext) return null;
  const to = (target: number) => {
    const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1]) && entry[0] !== "page"));
    if (target > 1) query.set("page", String(target));
    return query.size > 0 ? `${path}?${query}` : path;
  };
  return (
    <nav aria-label={t("common.pages")} className="flex items-center justify-end gap-2">
      {page > 1 ? (
        <Link href={to(page - 1)} className="btn btn-ghost btn-sm">
          <ChevronLeft size={15} /> {t("common.previousPage")}
        </Link>
      ) : null}
      <span className="figure px-1 text-[13px] text-muted">{page}</span>
      {hasNext ? (
        <Link href={to(page + 1)} className="btn btn-ghost btn-sm">
          {t("common.nextPage")} <ChevronRight size={15} />
        </Link>
      ) : null}
    </nav>
  );
}
