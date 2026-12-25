import Link from "next/link";
import type { Catalogue } from "@/lib/ops/catalogue";
import { type Slot, planMap } from "@/lib/ops/service-map";
import { SERVICE_STATUS, cn } from "@/lib/utils";

const WIDTH = 176;
const HEIGHT = 44;
/** A slot that only lets a line through. */
const PASS = 24;
const GAP_X = 28;
const GAP_Y = 58;

/** Who needs whom, from the top down. The same facts are written out on every service page. */
export function ServiceMap({ catalogue, label, hint }: { catalogue: Catalogue; label: string; hint: string }) {
  const plan = planMap(catalogue.edges);
  if (plan.rows.length === 0) return null;
  const sizeOf = (slot: Slot) => (slot.service === undefined ? PASS : WIDTH);
  const widthOf = (row: Slot[]) => row.reduce((sum, slot) => sum + sizeOf(slot) + GAP_X, -GAP_X);
  const width = Math.max(...plan.rows.map(widthOf));
  const height = plan.rows.length * (HEIGHT + GAP_Y) - GAP_Y;
  const at = new Map<string, { slot: Slot; x: number; y: number }>();
  plan.rows.forEach((row, y) => {
    let x = (width - widthOf(row)) / 2;
    for (const slot of row) {
      at.set(slot.key, { slot, x, y: y * (HEIGHT + GAP_Y) });
      x += sizeOf(slot) + GAP_X;
    }
  });
  const byId = new Map(catalogue.services.map((row) => [row.service.id, row]));
  const bad = (id: number) => ["partial_outage", "major_outage"].includes(byId.get(id)?.health.status ?? "");
  const path = (via: string[]) =>
    via.slice(1).map((key, index) => {
      const [a, b] = [at.get(via[index]!)!, at.get(key)!];
      const [x1, y1, x2, y2] = [a.x + sizeOf(a.slot) / 2, a.y + HEIGHT, b.x + sizeOf(b.slot) / 2, b.y];
      const bend = Math.max(24, Math.abs(y2 - y1) / 2);
      // Straight through a free slot, curved between the rows.
      return `${index === 0 ? `M${x1},${y1}` : `L${x1},${y1}`} C${x1},${y1 + bend} ${x2},${y2 - bend} ${x2},${y2}`;
    }).join(" ");
  // Broken lines are drawn last, on top of the quiet ones.
  const routes = [...plan.routes].sort((a, b) => Number(bad(a.edge.dependsOnId)) - Number(bad(b.edge.dependsOnId)));
  return (
    <>
      <p className="border-b border-line px-4 py-2.5 text-[13px] text-muted">{hint}</p>
      <div className="overflow-x-auto p-5">
        <div role="group" aria-label={label} className="relative mx-auto" style={{ width, height }}>
          <svg width={width} height={height} className="absolute inset-0" aria-hidden>
            {routes.map(({ edge, via }) => (
              <path key={`${edge.serviceId}-${edge.dependsOnId}`} d={path(via)} fill="none" strokeWidth={bad(edge.dependsOnId) ? 2 : 1.25} className={bad(edge.dependsOnId) ? "stroke-fire" : "stroke-line-strong"} />
            ))}
          </svg>
          {[...at.values()].map(({ slot, x, y }) => {
            const row = slot.service === undefined ? undefined : byId.get(slot.service);
            return row ? (
              <Link key={slot.key} href={`/services/${row.service.slug}`} style={{ left: x, top: y, width: WIDTH, height: HEIGHT }} className={cn("absolute flex items-center gap-2.5 rounded-control border bg-surface-2 px-3 text-[13px] font-medium transition-colors hover:border-accent", bad(row.service.id) ? "border-fire" : "border-line-strong/60")}>
                <span className={cn("lamp", SERVICE_STATUS[row.health.status].dot)} />
                <span className="truncate">{row.service.name}</span>
              </Link>
            ) : null;
          })}
        </div>
      </div>
    </>
  );
}
