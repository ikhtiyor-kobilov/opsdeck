import type { Service } from "@/db/schema";
import type { AlertRow } from "@/lib/ops/queries";

/** "manual" is the console's own source; the rest are named by whoever connected them. */
export function sourceName(source: string, t: (key: string) => string) {
  return source === "manual" ? t("al.manual") : source;
}

export type LampState = "critical" | "warning" | "info" | "maintenance" | "off";

export type ServiceTile = {
  key: string;
  title: string;
  lamp: LampState;
  /** Unacknowledged. Such a tile pulses until somebody accepts it. */
  flash: boolean;
  /** Alert title, or null when the lamp comes from the service status alone. */
  message: string | null;
  serviceStatus: Service["status"] | null;
  count: number;
  href: string;
};

type LiveAlert = Pick<AlertRow, "id" | "title" | "severity" | "status" | "serviceId" | "source">;
type ServiceLike = Pick<Service, "id" | "name" | "slug" | "status">;

const SEVERITY = { critical: 0, warning: 1, info: 2 } as const;
const STATE = { firing: 0, acknowledged: 1, suppressed: 2, resolved: 3 } as const;

/** The alert that decides how a tile looks: unacknowledged first, then the most severe. */
function leading(list: LiveAlert[]): LiveAlert | undefined {
  return [...list].sort((a, b) => STATE[a.status] - STATE[b.status] || SEVERITY[a.severity] - SEVERITY[b.severity])[0];
}

export function statusLamp(status: Service["status"]): LampState {
  if (status === "major_outage") return "critical";
  if (status === "maintenance") return "maintenance";
  return status === "operational" ? "off" : "warning";
}

function alertTile(alert: LiveAlert): Pick<ServiceTile, "lamp" | "flash" | "message"> {
  return { lamp: alert.status === "suppressed" ? "maintenance" : alert.severity, flash: alert.status === "firing", message: alert.title };
}

/** One tile per service, plus one per source for alerts that match no service. */
export function serviceTiles(services: ServiceLike[], alerts: LiveAlert[]): ServiceTile[] {
  const known = new Set(services.map((service) => service.id));
  const tiles = services.map<ServiceTile>((service) => {
    const own = alerts.filter((alert) => alert.serviceId === service.id);
    const lead = leading(own);
    const look = lead ? alertTile(lead) : { lamp: statusLamp(service.status), flash: false, message: null };
    // An outage somebody declared by hand is not hidden behind a lesser alert.
    if (!look.flash && service.status === "major_outage") look.lamp = "critical";
    return {
      key: `service-${service.id}`,
      title: service.name,
      ...look,
      serviceStatus: service.status,
      count: own.length,
      href: lead ? `/alerts?focus=${lead.id}` : `/services/${service.slug}`,
    };
  });
  const orphans = Map.groupBy(
    alerts.filter((alert) => alert.serviceId === null || !known.has(alert.serviceId)),
    (alert) => alert.source,
  );
  for (const [source, own] of orphans) {
    const lead = leading(own)!;
    tiles.push({ key: `source-${source}`, title: source, ...alertTile(lead), serviceStatus: null, count: own.length, href: `/alerts?focus=${lead.id}` });
  }
  return tiles;
}
