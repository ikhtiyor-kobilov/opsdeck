"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";

/** `empty` marks the choice that means "no filter" and keeps the address clean. */
export type FilterOption = { value: string; label: string; empty?: boolean };
export type FilterConfig = { key: string; label: string; options: FilterOption[] };

export function FilterBar({ placeholder, filters = [], ignore = [], keep, search = true }: { placeholder?: string; /** Off for a page that is filtered by lists alone. */ search?: boolean; filters?: FilterConfig[]; ignore?: string[]; keep?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const inAddress = searchParams.get("q") ?? "";
  const [query, setQuery] = useState(inAddress);
  // The back button changes the address under the box. What this box wrote there itself must not undo later typing.
  const [seen, setSeen] = useState(inAddress);
  const [sent, setSent] = useState(inAddress);
  if (seen !== inAddress) {
    setSeen(inAddress);
    if (inAddress !== sent) {
      setQuery(inAddress);
      setSent(inAddress);
    }
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const push = (key: string, value: string) => {
    // The address at the moment of the change, not the one this was rendered with.
    const params = new URLSearchParams(window.location.search);
    // Another filter is another list, so it starts at its first page.
    params.delete("page");
    for (const name of ignore) params.delete(name);
    if (value) params.set(key, value);
    else params.delete(key);
    startTransition(() => router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false }));
  };
  const active = filters.some((filter) => searchParams.get(filter.key)) || Boolean(searchParams.get("q"));

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      {search ? <div className="relative min-w-[220px] flex-1">
        {pending ? <Loader2 size={16} className="absolute left-3 top-1/2 -translate-y-1/2 animate-spin text-muted" /> : <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />}
        <input
          type="search"
          value={query}
          onChange={(event) => {
            const { value } = event.target;
            setQuery(value);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              setSent(value.trim());
              push("q", value.trim());
            }, 300);
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="input pl-9"
        />
      </div> : null}
      {filters.map((filter) => {
        const fallback = filter.options.findIndex((option) => option.empty ?? option.value === "all");
        const current = searchParams.get(filter.key);
        const selected = current === null ? fallback : filter.options.findIndex((option, index) => index !== fallback && option.value === current);
        return (
          <select
            key={filter.key}
            aria-label={filter.label}
            className="input w-auto max-w-[210px]"
            value={selected === -1 ? fallback : selected}
            onChange={(event) => {
              const index = Number(event.target.value);
              push(filter.key, index === fallback ? "" : filter.options[index]!.value);
            }}
          >
            {filter.options.map((option, index) => (
              <option key={index} value={index}>
                {option.label}
              </option>
            ))}
          </select>
        );
      })}
      {active ? (
        <button
          type="button"
          onClick={() => {
            clearTimeout(timer.current);
            setQuery("");
            setSent("");
            // `keep` is part of where we are, not of the filter.
            const kept = keep ? searchParams.get(keep) : null;
            startTransition(() => router.replace(keep && kept ? `${pathname}?${new URLSearchParams({ [keep]: kept })}` : pathname, { scroll: false }));
          }}
          className="btn btn-ghost"
        >
          <X size={15} /> {t("common.reset")}
        </button>
      ) : null}
    </div>
  );
}
