import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { LineChart } from "@/components/line-chart";
import { CodeBlock } from "@/components/secret";
import { SectionLink } from "@/components/section-link";
import { EditSlo } from "@/components/slo-manager";
import { SloStateChip } from "@/components/slo-state";
import { Facts, PageHeader, Panel, PanelHeader, Readouts } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { getI18n } from "@/lib/i18n";
import { formatPercent } from "@/lib/ops/monitor-rules";
import { listMonitors } from "@/lib/ops/monitors";
import { BURN_RULES, allowedDowntime, burnThreshold } from "@/lib/ops/slo";
import { listSlos, sloBurnDown } from "@/lib/ops/slos";
import { listServiceOptions } from "@/lib/queries";
import { hasPermission } from "@/lib/rbac";
import { cn, formatSeconds, isId } from "@/lib/utils";

type Props = { params: Promise<{ id: string }> };

const load = async (raw: string) => (isId(Number(raw)) ? (await listSlos({ id: Number(raw) }))[0] : undefined);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSection("slos");
  return { title: (await load((await params).id))?.name };
}

const span = (minutes: number) => (minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${minutes / 60} h` : `${minutes / 1440} d`);

export default async function SloPage({ params }: Props) {
  const [{ t }, user, { id }] = await Promise.all([getI18n(), requireSection("slos"), params]);
  const slo = await load(id);
  if (!slo) notFound();
  const canManage = hasPermission(user.role, "monitor:manage");
  const [days, services, monitors] = await Promise.all([sloBurnDown(slo, user.timezone), canManage ? listServiceOptions() : [], canManage ? listMonitors() : []]);
  const { status } = slo;
  const rate = (minutes: number) => status.burn.find((row) => row.minutes === minutes)?.rate ?? null;

  return (
    <div className="space-y-4">
      <BackLink href="/slos">{t("nav.slos")}</BackLink>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {slo.name} <SloStateChip state={status.state} t={t} />
          </span>
        }
        description={slo.description}
        actions={canManage ? <EditSlo slo={slo} services={services} monitors={monitors} /> : null}
      />
      <p className={cn("rounded-control border px-4 py-3 text-[14px]", status.state === "burning" || status.state === "exhausted" ? "border-fire/50 bg-fire/12" : "border-line bg-surface")}>{t(`slo.advice.${status.state}`)}</p>
      <Readouts
        items={[
          { label: t("slo.actual"), value: formatPercent(status.sli, 3), hint: t("slo.targetIs", { target: slo.target }), tone: status.sli !== null && status.sli < slo.target ? "danger" : "default" },
          { label: t("slo.budgetLeft"), value: status.budgetLeft === null ? "–" : `${Math.round(status.budgetLeft * 100)}%`, tone: status.budgetLeft === null ? "default" : status.budgetLeft <= 0 ? "danger" : status.budgetLeft < 0.25 ? "warn" : "ok" },
          { label: t("slo.badLeft"), value: status.budgetLeft === null ? "–" : Math.max(0, status.badLeft).toLocaleString("en-US").replaceAll(",", " "), hint: t("slo.ofTotal", { count: slo.counts.total.toLocaleString("en-US").replaceAll(",", " ") }) },
          { label: t("slo.exhaustedIn"), value: status.exhaustedInHours === null ? "–" : formatSeconds(status.exhaustedInHours * 3600), hint: t("slo.exhaustedHint") },
        ]}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_330px]">
        <div className="space-y-4">
          <Panel as="section">
            <LineChart title={t("slo.burnDown")} unit="percent" badLabel={t("slo.bad")} points={days.map((day) => ({ label: day.day.slice(5).split("-").reverse().join("."), value: Math.round(day.left * 1000) / 10, bad: Math.round(day.bad) }))} />
          </Panel>
          <Panel as="section" className="overflow-x-auto">
            <PanelHeader title={t("slo.rules")} subtitle={t("slo.rulesHint")} />
            <table className="table">
              <thead>
                <tr>
                  <th>{t("slo.windows")}</th>
                  <th className="text-right!">{t("slo.threshold")}</th>
                  <th className="text-right!">{t("slo.now")}</th>
                  <th>{t("common.severity")}</th>
                </tr>
              </thead>
              <tbody>
                {BURN_RULES.map((rule) => {
                  const threshold = burnThreshold(rule, slo.windowDays, slo.target);
                  const firing = status.firing?.key === rule.key;
                  return (
                    <tr key={rule.key}>
                      <td className="figure">
                        {span(rule.longMinutes)} / {span(rule.shortMinutes)}
                      </td>
                      <td className="figure text-right">{threshold.toFixed(1)}×</td>
                      <td className={cn("figure text-right", firing && "text-danger")}>{[rule.longMinutes, rule.shortMinutes].map((minutes) => (rate(minutes) === null ? "–" : `${rate(minutes)!.toFixed(1)}×`)).join(" / ")}</td>
                      <td>{t(`al.sev.${rule.severity}`)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        </div>
        <aside className="space-y-4">
          <Panel as="section" className="p-4">
            <Facts
              items={[
                [t("common.service"), <SectionLink key="service" href={`/services/${slo.serviceSlug}`} className="link">{slo.serviceName}</SectionLink>],
                [t("slo.source"), slo.monitorId ? <SectionLink key="monitor" href={`/monitors/${slo.monitorId}`} className="link">{slo.monitorName}</SectionLink> : t("slo.sourceApi")],
                [t("slo.latency"), slo.latencyMs ? `${slo.latencyMs} ms` : null],
                [t("slo.window"), t("oc.days", { count: slo.windowDays })],
                [t("slo.downtime"), formatSeconds(allowedDowntime(slo.target, slo.windowDays))],
                [t("slo.alerting"), t(slo.alerting ? "common.yes" : "common.off")],
              ]}
            />
          </Panel>
          {slo.monitorId === null && canManage ? (
            <Panel as="section" className="space-y-3 p-4">
              <h2 className="text-[14px]">{t("slo.push")}</h2>
              <p className="text-[13px] text-muted">{t("slo.pushHint")}</p>
              <CodeBlock>{`curl -fsS ${baseUrl()}/api/slos/${slo.id}/events \\\n  -H "authorization: Bearer $OPSCRAFT_TOKEN" \\\n  -H "content-type: application/json" \\\n  -d '{"good": 9987, "total": 10000}'`}</CodeBlock>
            </Panel>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
