import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Fits the integer keys of the database; anything larger would be an SQL error, not "not found". */
export const isId = (value: number) => Number.isInteger(value) && value > 0 && value <= 2_147_483_647;

const CYRILLIC: Record<string, string> = Object.fromEntries(
  "а:a б:b в:v г:g д:d е:e ё:yo ж:j з:z и:i й:y к:k л:l м:m н:n о:o п:p р:r с:s т:t у:u ф:f х:x ц:ts ч:ch ш:sh щ:sch ъ: ы:i ь: э:e ю:yu я:ya ў:o қ:q ғ:g ҳ:h"
    .split(" ")
    .map((pair) => pair.split(":") as [string, string]),
);

/** Address part for a name. Uzbek and Russian Cyrillic is transliterated; a name with nothing usable still gets an address. */
export function slugify(value: string) {
  const slug = value
    .toLowerCase()
    .replace(/[\u0400-\u04ff]/g, (letter) => CYRILLIC[letter] ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'"`‘’ʻʼ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return slug || Math.random().toString(36).slice(2, 10);
}

/** For audit text, which is stored once and read by people in any zone. */
export function formatDateTime(value: Date | string | null | undefined) {
  if (!value) return "–";
  return `${new Date(value).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function initials(name: string | null | undefined) {
  return (
    (name ?? "")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

/** The colour a person picks for their initials. All of them carry white text. */
export const ACCENTS: Record<string, string> = {
  cyan: "bg-[#2b6573]",
  violet: "bg-[#5a4f8a]",
  emerald: "bg-[#2d6a53]",
  amber: "bg-[#7a5524]",
  rose: "bg-[#84435c]",
};

export const RUNBOOK_STATUS = {
  draft: { className: "bg-surface-2 text-ink ring-line-strong/60" },
  published: { className: "bg-safe/15 text-ok ring-safe/50" },
  deprecated: { className: "bg-alarm/15 text-hot ring-alarm/50" },
} as const;

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  return bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
