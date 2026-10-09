import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CircleAlert, Clock } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { Chip } from "@/components/ui";
import { Brand } from "@/components/logo";
import { getI18n } from "@/lib/i18n";
import { listIncidents, listServicesWithHealth } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { INCIDENT_STATUS, SERVICE_STATUS, SEVERITY, cn, relativeTime } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Service status",
  description: "Public service health and active incidents.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const [{ t }, appSettings] = await Promise.all([getI18n(), getSettings()]);
  if (!appSettings.statusPagePublic) {
    // internal deployment: no public health surface
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <div className="panel max-w-md p-8 text-center">
          <h1 className="text-lg font-semibold tracking-tight">403</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            {t("st.disabled")}
          </p>
        </div>
      </div>
    );
  }

  const [services, activeIncidents, resolvedIncidents] = await Promise.all([
    listServicesWithHealth(),
    listIncidents({ status: "open" }),
    listIncidents({ status: "resolved" }),
  ]);

  const degraded = services.filter((s) => s.service.status !== "operational");
  const recent = resolvedIncidents.slice(0, 5);
  const allGood = degraded.length === 0 && activeIncidents.length === 0;

  const severityLabel = (key: keyof typeof SEVERITY) => t(`sev.${key}`) as string;
  const statusLabel = (key: keyof typeof INCIDENT_STATUS) => t(`status.${key}`) as string;

  return (
    <div className="relative min-h-dvh">
      <div className="pointer-events-none absolute inset-0 aurora-strong opacity-40" />

      <main className="relative mx-auto w-full max-w-4xl px-4 py-10 sm:py-16">
        <header className="mb-10 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <Brand size={38} subtitle="self-hosted · live" />
              <span className="label hidden sm:block">{t("st.title")}</span>
            </div>
          </div>
          <AutoRefresh intervalSeconds={30} label={t("common.loading").split("…")[0]} />
        </header>

        <section
          className={cn(
            "relative overflow-hidden rounded-[22px] border p-8 animate-pop",
            allGood
              ? "border-emerald-500/30 bg-emerald-500/[0.07]"
              : "border-rose-500/40 bg-rose-500/[0.07]",
          )}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px overflow-hidden tick" />
          <div className="flex items-start gap-4">
            <span
              className={cn(
                "flex size-11 items-center justify-center rounded-2xl",
                allGood
                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                  : "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30",
              )}
            >
              {allGood ? <CheckCircle2 size={22} /> : <CircleAlert size={22} />}
            </span>
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">
                {allGood
                  ? t("st.allGood")
                  : t("st.degradedTitle", {
                      services: degraded.length,
                      incidents: activeIncidents.length,
                    })}
              </h1>
              <p className="mt-1.5 text-[13.5px] text-muted">
                {allGood
                  ? t("st.allGoodDesc", { count: services.length })
                  : t("st.degradedDesc")}
              </p>
            </div>
          </div>
        </section>

        {activeIncidents.length > 0 ? (
          <section className="mt-8">
            <h2 className="label mb-3">{t("st.activeIncidents")}</h2>
            <ul className="space-y-2.5">
              {activeIncidents.map((incident) => (
                <li
                  key={incident.id}
                  className="panel flex flex-wrap items-center gap-3 p-4 animate-fade-up"
                >
                  <Chip className={SEVERITY[incident.severity].className}>
                    {severityLabel(incident.severity)}
                  </Chip>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium">{incident.title}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-faint">
                      {incident.serviceName ?? "platform"} · {relativeTime(incident.detectedAt)}
                    </p>
                  </div>
                  <Chip
                    className={INCIDENT_STATUS[incident.status].className}
                    dot={INCIDENT_STATUS[incident.status].dot}
                  >
                    {statusLabel(incident.status)}
                  </Chip>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {services.length > 0 ? (
          <section className="mt-8">
            <h2 className="label mb-3">{t("st.services")}</h2>
            <ul className="panel divide-y divide-line/70 overflow-hidden">
              {services.map(({ service }) => {
                const status = SERVICE_STATUS[service.status];
                return (
                  <li key={service.id} className="flex items-center gap-3 px-5 py-3.5">
                    <span className={cn("size-2 rounded-full", status.dot)} />
                    <span className="min-w-0 flex-1 truncate font-mono text-[13px]">
                      {service.name}
                    </span>
                    <span className={cn("text-[12.5px]", status.className)}>
                      {t(`svc.${service.status}`)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {recent.length > 0 ? (
          <section className="mt-8">
            <h2 className="label mb-3">{t("st.recentlyResolved")}</h2>
            <ul className="panel divide-y divide-line/70 overflow-hidden">
              {recent.map((incident) => (
                <li key={incident.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <Chip className={SEVERITY[incident.severity].className}>
                    {severityLabel(incident.severity)}
                  </Chip>
                  <span className="min-w-0 flex-1 truncate text-[13.5px]">{incident.title}</span>
                  <span className="flex items-center gap-1.5 font-mono text-[11px] text-faint">
                    <Clock size={11} /> {relativeTime(incident.resolvedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-6 text-[11px] text-faint">
          <span>{t("st.footer")}</span>
          <Link href="/login" className="link-underline text-muted">
            {t("st.teamSignIn")}
          </Link>
        </footer>
      </main>
    </div>
  );
}
