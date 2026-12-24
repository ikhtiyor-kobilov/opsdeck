"use client";

import { Printer } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";

export function PrintButton() {
  const { t } = useI18n();
  return (
    <button type="button" onClick={() => window.print()} className="btn btn-ghost no-print">
      <Printer size={16} /> {t("common.print")}
    </button>
  );
}
