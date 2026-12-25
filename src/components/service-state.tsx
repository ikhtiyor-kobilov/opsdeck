import type { Translator } from "@/lib/i18n";
import type { HealthReason, ServiceHealth } from "@/lib/ops/health";
import { SERVICE_STATUS, cn } from "@/lib/utils";

/** The status the console has worked out, and what made it so. */
export function ServiceState({ health, t, withReason = true }: { health: ServiceHealth; t: Translator; withReason?: boolean }) {
  const reason: HealthReason | null = withReason ? health.reason : null;
  return (
    <span className="inline-flex items-baseline gap-2 text-[14px]">
      <span className={cn("lamp self-center", SERVICE_STATUS[health.status].dot)} />
      <span>
        <span className={cn(health.status !== "operational" && SERVICE_STATUS[health.status].className)}>{t(`svc.${health.status}`)}</span>
        {reason ? <span className="block text-[13px] text-muted">{t(`svcs.reason.${reason}`)}</span> : null}
      </span>
    </span>
  );
}
