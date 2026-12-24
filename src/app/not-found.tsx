import Link from "next/link";
import { Brand } from "@/components/logo";
import { getI18n } from "@/lib/i18n";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-start justify-center gap-4 px-5 py-12">
      <Brand size={30} />
      <h1 className="text-[24px]">{t("err.notFound")}</h1>
      <p className="text-[15px] text-muted">{t("err.notFoundHint")}</p>
      <Link href="/" className="btn btn-primary">
        {t("err.home")}
      </Link>
    </main>
  );
}
