import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Activity, BookOpen, Boxes, ShieldCheck, Timer } from "lucide-react";
import { LoginForm } from "@/components/login-form";
import { I18nProvider } from "@/components/i18n-provider";
import { WebGLBackground } from "@/components/webgl-background";
import { GradientText } from "@/components/motion";
import { Brand } from "@/components/logo";
import { getCurrentUser } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";
import { getI18n } from "@/lib/i18n";

export const metadata: Metadata = { title: "Sign in" };

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  await ensureBootstrap();
  const user = await getCurrentUser();
  if (user) redirect("/");

  const { locale, t } = await getI18n();

  const capabilities = [
    { icon: <BookOpen size={14} />, label: t("lg.capRunbooks") },
    { icon: <Activity size={14} />, label: t("lg.capIncidents") },
    { icon: <Timer size={14} />, label: t("lg.capOncall") },
    { icon: <Boxes size={14} />, label: t("lg.capServices") },
  ];

  return (
    <I18nProvider locale={locale}>
      <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
        <WebGLBackground intensity={0.8} />
        <div className="pointer-events-none absolute inset-0 aurora-strong opacity-60" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px overflow-hidden tick" />

        <div className="relative grid w-full max-w-5xl overflow-hidden rounded-[26px] border border-line bg-canvas-2/70 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl lg:grid-cols-[1.05fr_0.95fr]">
          <div className="relative hidden flex-col justify-between gap-10 border-r border-line p-10 lg:flex">
            <div>
              <div className="flex items-center gap-3 float-slow">
                <Brand size={44} subtitle="self-hosted ops console" />
              </div>

              <h1 className="mt-10 text-[30px] leading-[1.15] font-semibold tracking-tight text-ink">
                {t("lg.heroTitle1")}{" "}
                <GradientText>{t("lg.heroTitle2")}</GradientText>
              </h1>
              <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-muted">
                {t("lg.heroDesc")}
              </p>

              <ul className="mt-8 space-y-2.5">
                {capabilities.map((capability, index) => (
                  <li
                    key={capability.label}
                    className="flex items-center gap-3 text-[13px] text-muted animate-fade-up"
                    style={{ animationDelay: `${index * 70}ms` }}
                  >
                    <span className="flex size-7 items-center justify-center rounded-lg bg-accent/10 text-accent ring-1 ring-accent/20">
                      {capability.icon}
                    </span>
                    {capability.label}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-faint">
              <ShieldCheck size={13} className="text-ok" />
              {t("lg.selfHosted")}
            </div>
          </div>

          <div className="relative p-8 sm:p-10">
            <div className="mb-7 lg:hidden">
              <Brand size={40} subtitle="self-hosted ops console" />
            </div>
            <h2 className="text-xl font-semibold tracking-tight">{t("lg.title")}</h2>
            <p className="mt-1.5 mb-7 text-[13px] text-muted">{t("lg.subtitle")}</p>
            <LoginForm />
          </div>
        </div>
      </div>
    </I18nProvider>
  );
}
