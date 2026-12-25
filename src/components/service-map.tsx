import Link from "next/link";
import type { Catalogue } from "@/lib/ops/catalogue";
import { layers } from "@/lib/ops/service-map";
import { SERVICE_STATUS, cn } from "@/lib/utils";

const WIDTH = 168;
const HEIGHT = 44;
const GAP_X = 28;
const GAP_Y = 62;

/** Who needs whom, from the top down. The same facts are written out on every service page. */
export function ServiceMap({ catalogue, label }: { catalogue: Catalogue; label: string }) {
  const rows = layers(catalogue.edges);
  if (rows.length === 0) return null;
  const width = Math.max(...rows.map((row) => row.length)) * (WIDTH + GAP_X) - GAP_X;
  const height = rows.length * (HEIGHT + GAP_Y) - GAP_Y;
  const at = new Map(rows.flatMap((row, y) => row.map((id, x) => [id, { x: (width - (row.length * (WIDTH + GAP_X) - GAP_X)) / 2 + x * (WIDTH + GAP_X), y: y * (HEIGHT + GAP_Y) }] as const)));
  const byId = new Map(catalogue.services.map((row) => [row.service.id, row]));
  const bad = (id: number) => ["partial_outage", "major_outage"].includes(byId.get(id)?.health.status ?? "");
  return (
    <div className="overflow-x-auto p-5">
      <div role="group" aria-label={label} className="relative mx-auto" style={{ width, height }}>
        <svg width={width} height={height} className="absolute inset-0" aria-hidden>
          {catalogue.edges.map((edge) => {
            const from = at.get(edge.serviceId)!;
            const to = at.get(edge.dependsOnId)!;
            const [x1, y1, x2, y2] = [from.x + WIDTH / 2, from.y + HEIGHT, to.x + WIDTH / 2, to.y];
            const bend = Math.max(24, Math.abs(y2 - y1) / 2);
            return <path key={`${edge.serviceId}-${edge.dependsOnId}`} d={`M${x1},${y1} C${x1},${y1 + bend} ${x2},${y2 - bend} ${x2},${y2}`} fill="none" strokeWidth={bad(edge.dependsOnId) ? 2 : 1.25} className={bad(edge.dependsOnId) ? "stroke-fire" : "stroke-line-strong"} />;
          })}
        </svg>
        {[...at].map(([id, place]) => {
          const row = byId.get(id);
          return row ? (
            <Link key={id} href={`/services/${row.service.slug}`} style={{ left: place.x, top: place.y, width: WIDTH, height: HEIGHT }} className={cn("absolute flex items-center gap-2.5 rounded-control border bg-surface-2 px-3 text-[13px] font-medium transition-colors hover:border-accent", bad(id) ? "border-fire" : "border-line-strong/60")}>
              <span className={cn("lamp", SERVICE_STATUS[row.health.status].dot)} />
              <span className="truncate">{row.service.name}</span>
            </Link>
          ) : null;
        })}
      </div>
    </div>
  );
}
