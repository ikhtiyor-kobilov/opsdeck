import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { ChangeActions, EditChange } from "@/components/change-form";
import { SectionLink } from "@/components/section-link";
import { Time } from "@/components/time";
import { Chip, PageHeader, Panel, PanelHeader } from "@/components/ui";
import { requireSection } from "@/lib/auth";
import { getI18n } from "@/lib/i18n";
import { calloutLabels, renderMarkdown } from "@/lib/markdown";
import { CHANGE_RULES, availableActions, isEditable } from "@/lib/ops/changes";
import { alertText } from "@/lib/ops/service-board";
import { getChange, listMemberOptions } from "@/lib/ops/queries";
import { listSlos } from "@/lib/ops/slos";
import { listServiceOptions } from "@/lib/queries";
import { canWrite } from "@/lib/rbac";
import { sectionsFor } from "@/lib/settings";
import { ALERT_SEVERITY, CHANGE_STATUS, RISK, cn, isId } from "@/lib/utils";

type Props = { params: Promise<{ id: string }> };

const load = async (params: Props["params"]) => {
  const id = Number((await params).id);
  return isId(id) ? getChange(id) : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireSection("changes");
  const row = await load(params);
  return { title: row ? `${row.change.ref} ${row.change.title}` : undefined };
}

const STAGES = ["draft", "pending_approval", "approved", "in_progress", "completed"] as const;

export default async function ChangePage({ params }: Props) {
  const [{ t, locale }, user, row] = await Promise.all([getI18n(), requireSection("changes"), load(params)]);
  if (!row) notFound();
  const open = await sectionsFor(user.role);
  const { change } = row;
  const mine = change.requesterId === user?.id;
  const editable = isEditable(change.status) && canWrite(user, "change:request") && (mine || canWrite(user, "change:approve"));
  const [services, members] = editable ? await Promise.all([listServiceOptions(), listMemberOptions()]) : [[], []];
  // A spent error budget means the service has already hurt its users enough this month.
  const spent = open.has("slos") && change.serviceIds.length > 0 && !["completed", "failed", "cancelled", "rejected"].includes(change.status) ? (await listSlos()).filter((slo) => change.serviceIds.includes(slo.serviceId) && ["exhausted", "burning"].includes(slo.status.state)) : [];
  const actions = availableActions(change.status).filter((action) => canWrite(user, CHANGE_RULES[action].permission));
  const stage = STAGES.indexOf(change.status as (typeof STAGES)[number]);

  const documents = [
    { title: t("ch.why"), text: change.description },
    { title: t("ch.impact"), text: change.impact },
    { title: t("ch.plan"), text: change.implementationPlan },
    { title: t("ch.rollback"), text: change.rollbackPlan },
  ].filter((document) => document.text);

  const facts: [string, React.ReactNode][] = [
    [t("ch.start"), <Time key="s" value={change.plannedStart} />],
    [t("ch.end"), <Time key="e" value={change.plannedEnd} />],
    [t("ch.requester"), change.requesterName],
    [t("ch.implementer"), row.implementerName],
  ];
  if (change.decidedAt) facts.push([t("ch.decided"), <span key="d">{change.approverName ?? t("ch.preApproved")}, <Time value={change.decidedAt} /></span>]);
  if (change.decisionNote) facts.push([t("ch.decisionNote"), change.decisionNote]);
  if (change.actualStart) facts.push([t("ch.actualStart"), <Time key="as" value={change.actualStart} />]);
  if (change.actualEnd) facts.push([t("ch.actualEnd"), <Time key="ae" value={change.actualEnd} />]);
  if (change.outcomeNote) facts.push([t("ch.outcome"), change.outcomeNote]);

  return (
    <div className="space-y-4">
      <BackLink href="/changes">{t("nav.changes")}</BackLink>
      <PageHeader
        title={
          <>
            <span className="mr-3 text-muted">{change.ref}</span>
            {change.title}
          </>
        }
        actions={editable ? <EditChange change={change} services={services} members={members} canDelete={change.status === "draft" && (mine || canWrite(user, "content:delete"))} /> : null}
      />
      <div className="flex flex-wrap gap-2">
        <Chip className={CHANGE_STATUS[change.status]}>{t(`ch.status.${change.status}`)}</Chip>
        <Chip className={RISK[change.risk]}>{t("ch.riskIs", { risk: t(`ch.risk.${change.risk}`).toLowerCase() })}</Chip>
        <Chip>{t(`ch.kind.${change.kind}`)}</Chip>
      </div>

      {spent.length > 0 ? (
        <div className="notice">
          <p className="font-semibold">{t("ch.budgetSpent")}</p>
          <ul className="mt-1 text-[14px]">
            {spent.map((slo) => (
              <li key={slo.id}>
                <Link href={`/slos/${slo.id}`} className="link">
                  {slo.serviceName}: {slo.name}
                </Link>
                , {t(`slo.state.${slo.status.state}`).toLowerCase()}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {row.conflicts.length > 0 ? (
        <div className="notice">
          <p className="font-semibold">{t("ch.conflicts")}</p>
          <ul className="mt-1 space-y-0.5 text-[14px]">
            {row.conflicts.map((other) => (
              <li key={other.id}>
                <Link href={`/changes/${other.id}`} className="link">
                  {other.ref}
                </Link>{" "}
                {other.title}, <Time value={other.plannedStart} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {documents.length === 0 ? (
            <Panel>
              <p className="px-4 py-5 text-[14px] text-muted">{t("ch.noDocuments")}</p>
            </Panel>
          ) : (
            documents.map((document) => (
              <Panel as="section" key={document.title}>
                <PanelHeader title={document.title} />
                <div className="md max-w-[80ch] px-4 py-4" dangerouslySetInnerHTML={{ __html: renderMarkdown(document.text!, calloutLabels(t)) }} />
              </Panel>
            ))
          )}
        </div>
        <div className="space-y-4">
          <Panel as="section">
            <PanelHeader title={t("ch.progress")} />
            {stage >= 0 ? (
              <ol className="space-y-0 px-4 py-4">
                {STAGES.map((name, index) => (
                  <li key={name} className="flex gap-3">
                    <span className="flex flex-col items-center">
                      <span className={cn("mt-1 size-3 rounded-full border-2", index < stage || change.status === "completed" ? "border-safe bg-safe" : index === stage ? "border-accent bg-accent" : "border-line-strong")} />
                      {index < STAGES.length - 1 ? <span className={cn("w-0.5 flex-1", index < stage ? "bg-safe" : "bg-line-strong")} /> : null}
                    </span>
                    <span className={cn("pb-3 text-[14px]", index === stage ? "font-semibold" : index > stage && "text-muted")}>{t(`ch.status.${name}`)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="px-4 py-4 text-[14px] font-semibold">{t(`ch.status.${change.status}`)}</p>
            )}
            {actions.length > 0 ? <ChangeActions id={change.id} seen={change.updatedAt.toISOString()} actions={actions} /> : null}
          </Panel>
          <Panel as="section">
            <PanelHeader title={t("common.details")} />
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-4 py-4 text-[14px]">
              {facts.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="label">{label}</dt>
                  <dd>{value ?? "–"}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel as="section">
            <PanelHeader title={t("ch.services")} />
            <div className="space-y-2 px-4 py-4 text-[14px]">
              {row.services.length === 0 ? <p className="text-muted">{t("ch.noServices")}</p> : null}
              {row.services.map((service) => (
                <p key={service.id}>
                  <SectionLink href={`/services/${service.slug}`} className="link">
                    {service.name}
                  </SectionLink>
                </p>
              ))}
              <p className="text-muted">{t(change.suppressAlerts ? "ch.suppressOn" : "ch.suppressOff")}</p>
            </div>
          </Panel>
          {open.has("alerts") && row.suppressed.length > 0 ? (
            <Panel as="section">
              <PanelHeader title={t("ch.heldAlerts")} />
              <ul className="divide-y divide-line">
                {row.suppressed.map((alert) => (
                  <li key={alert.id}>
                    <Link href={`/alerts?state=all&focus=${alert.id}`} className="flex items-center gap-3 px-4 py-2.5 text-[14px] hover:bg-surface-2">
                      <Chip className={ALERT_SEVERITY[alert.severity]}>{t(`al.sev.${alert.severity}`)}</Chip>
                      <span className="min-w-0 flex-1 truncate">{alertText(alert.title, alert.source, locale, t)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
