"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { useI18n } from "@/components/i18n-provider";

const OPTIONS = [7, 14, 30, 90] as const;

/** Lets the incident-volume panel switch its window instead of being stuck at 14 days. */
export function DashboardTimeframe({ value }: { value: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const onChange = (days: number) => {
    const params = new URLSearchParams(searchParams.toString());
    if (days === 14) params.delete("trend");
    else params.set("trend", String(days));
    const query = params.toString();
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname));
  };

  return (
    <select
      value={value}
      disabled={pending}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={t("dash.timeframe")}
      className="input w-auto py-1.5 text-[12px]"
    >
      {OPTIONS.map((days) => (
        <option key={days} value={days}>
          {t("dash.timeframeDays", { days })}
        </option>
      ))}
    </select>
  );
}
