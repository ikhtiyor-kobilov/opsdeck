import { INCIDENT_STATUS_ORDER, type IncidentStatusKey } from "@/lib/utils";

export type TimelineEvent = {
  status: IncidentStatusKey | null;
  createdAt: Date | string;
};

export type TimelineSegment = {
  status: IncidentStatusKey;
  start: Date;
  end: Date;
  ongoing: boolean;
};

/**
 * Status-change updates (oldest first) plus the incident's own bounds reduce
 * to a sequence of status segments — the Gantt bar is just this array
 * rendered as proportional-width blocks.
 */
export function buildIncidentTimeline(
  detectedAt: Date | string,
  resolvedAt: Date | string | null,
  updates: TimelineEvent[],
  now: Date = new Date(),
): TimelineSegment[] {
  const start = new Date(detectedAt);
  const end = resolvedAt ? new Date(resolvedAt) : now;

  const statusChanges = updates
    .filter((u): u is TimelineEvent & { status: IncidentStatusKey } => u.status !== null)
    .map((u) => ({ status: u.status, at: new Date(u.createdAt) }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  const boundaries = [{ status: "open" as IncidentStatusKey, at: start }, ...statusChanges];

  const segments: TimelineSegment[] = [];
  for (let i = 0; i < boundaries.length; i++) {
    const segStart = boundaries[i]!.at;
    const segEnd = i + 1 < boundaries.length ? boundaries[i + 1]!.at : end;
    segments.push({
      status: boundaries[i]!.status,
      start: segStart,
      end: segEnd,
      ongoing: i === boundaries.length - 1 && !resolvedAt,
    });
  }
  return segments;
}

export function statusRank(status: IncidentStatusKey) {
  return INCIDENT_STATUS_ORDER.indexOf(status);
}
