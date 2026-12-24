"use client";

import { useRouter } from "next/navigation";
import { ActionButton } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";

/** Deletes the record this page is about and leaves the page. */
export function RedirectingDelete({ url, to }: { url: string; to: string }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <ActionButton url={url} method="DELETE" confirm={t("common.deleteAsk")} then={() => router.push(to)}>
      {t("common.delete")}
    </ActionButton>
  );
}
