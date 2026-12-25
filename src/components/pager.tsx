import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Translator } from "@/lib/i18n";
import type { Paged } from "@/lib/paging";

/** Earlier and later pages of a list; the filters in the address stay as they are. */
export function Pager({ path, params, list, name = "page", t }: { path: string; params: Record<string, string | undefined>; list: Paged<unknown>; /** For a second list on the same screen. */ name?: string; t: Translator }) {
  const { page, pages, size, total } = list;
  if (pages === 1) return null;
  const to = (target: number) => {
    const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1]) && entry[0] !== name));
    if (target > 1) query.set(name, String(target));
    return query.size > 0 ? `${path}?${query}` : path;
  };
  return (
    <nav aria-label={t("common.pages")} className="no-print flex flex-wrap items-center gap-2 text-[13px] text-muted">
      <span className="figure mr-auto">
        {(page - 1) * size + 1}–{Math.min(page * size, total)} / {total}
      </span>
      {page > 1 ? (
        <Link href={to(page - 1)} className="btn btn-ghost btn-sm">
          <ChevronLeft size={15} /> {t("common.previousPage")}
        </Link>
      ) : null}
      <span className="figure px-1">
        {page}/{pages}
      </span>
      {page < pages ? (
        <Link href={to(page + 1)} className="btn btn-ghost btn-sm">
          {t("common.nextPage")} <ChevronRight size={15} />
        </Link>
      ) : null}
    </nav>
  );
}
