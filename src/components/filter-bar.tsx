"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useI18n } from "@/components/i18n-provider";
import { Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type FilterConfig = {
  key: string;
  label: string;
  options: { value: string; label: string }[];
};

export function FilterBar({
  placeholder,
  filters = [],
}: {
  placeholder: string;
  filters?: FilterConfig[];
}) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");

  const push = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    startTransition(() => router.replace(`${pathname}?${params.toString()}`));
  };

  useEffect(() => {
    const id = setTimeout(() => {
      if ((searchParams.get("q") ?? "") !== query) push("q", query);
    }, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const active = [...searchParams.entries()].some(([k, v]) => v && k !== "q");

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[220px] flex-1">
        <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="input pl-10"
        />
        {pending ? (
          <Loader2 size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-accent" />
        ) : null}
      </div>

      {filters.map((filter) => (
        <select
          key={filter.key}
          value={searchParams.get(filter.key) ?? "all"}
          onChange={(e) => push(filter.key, e.target.value === "all" ? "" : e.target.value)}
          className="input w-auto min-w-[150px] py-2.5 text-[13px]"
          aria-label={filter.label}
        >
          {filter.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ))}

      {active ? (
        <button
          onClick={() =>
            startTransition(() => router.replace(pathname))
          }
          className="btn btn-ghost btn-sm"
        >
          <X size={13} /> Reset
        </button>
      ) : null}

      <span className={cn("label ml-auto", pending ? "text-accent" : "text-faint")}>
        {pending ? t("common.filtering") : t("common.instant")}
      </span>
    </div>
  );
}
