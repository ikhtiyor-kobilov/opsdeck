type Edge = { serviceId: number; dependsOnId: number };

/**
 * A row for every service that has a connection: the ones nothing depends on
 * come first, and each stands below everything that needs it. A loop is cut where
 * it closes, so the drawing always ends.
 */
export function layers(edges: Edge[]): number[][] {
  const ids = [...new Set(edges.flatMap((edge) => [edge.serviceId, edge.dependsOnId]))];
  const depth = new Map<number, number>();
  const visit = (id: number, path: ReadonlySet<number>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const above = edges.filter((edge) => edge.dependsOnId === id && !path.has(edge.serviceId)).map((edge) => visit(edge.serviceId, new Set([...path, id])) + 1);
    const found = Math.max(0, ...above);
    // Inside a loop the answer depends on where the walk began, so only the outermost call is remembered.
    if (path.size === 0 || above.length === 0) depth.set(id, found);
    return found;
  };
  for (const id of ids) visit(id, new Set());
  const rows: number[][] = [];
  for (const id of ids) (rows[depth.get(id)!] ??= []).push(id);
  return rows.filter(Boolean);
}

/** A place in a row: a service, or a gap kept free for the line of a dependency that passes this row. */
export type Slot = { key: string; service?: number };
export type MapPlan = { rows: Slot[][]; routes: { edge: Edge; via: string[] }[] };

const SWEEPS = 6;

/**
 * Where everything stands. A dependency that skips rows gets a free slot in each
 * of them, so that its line never runs behind a service it has nothing to do
 * with. Then every row is sorted by the middle of its neighbours, up and down a
 * few times, which removes most crossings.
 */
export function planMap(edges: Edge[]): MapPlan {
  const rows: Slot[][] = layers(edges).map((row) => row.map((id) => ({ key: `s${id}`, service: id })));
  const level = new Map(rows.flatMap((row, y) => row.map((slot) => [slot.service!, y] as const)));
  const routes = edges.map((edge) => {
    const [from, to] = [level.get(edge.serviceId)!, level.get(edge.dependsOnId)!];
    const via = [`s${edge.serviceId}`];
    for (let y = from + 1; y < to; y += 1) {
      const key = `e${edge.serviceId}-${edge.dependsOnId}-${y}`;
      rows[y]!.push({ key });
      via.push(key);
    }
    return { edge, via: [...via, `s${edge.dependsOnId}`] };
  });

  const links = routes.flatMap(({ via }) => via.slice(1).map((key, index) => [via[index]!, key] as const));
  const neighbours = Map.groupBy([...links, ...links.map(([a, b]) => [b, a] as const)], ([key]) => key);
  // Measured from the centre of a row, because that is how the rows are drawn.
  const position = new Map<string, number>();
  const place = (row: Slot[]) => row.forEach((slot, x) => position.set(slot.key, x - (row.length - 1) / 2));
  rows.forEach(place);
  for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
    const down = sweep % 2 === 0;
    for (const y of down ? rows.keys() : [...rows.keys()].reverse()) {
      const beside = new Set((rows[down ? y - 1 : y + 1] ?? []).map((slot) => slot.key));
      if (beside.size === 0) continue;
      const wish = new Map(rows[y]!.map((slot) => {
        const near = (neighbours.get(slot.key) ?? []).flatMap(([, other]) => (beside.has(other) ? [position.get(other)!] : []));
        return [slot.key, near.length ? near.reduce((sum, x) => sum + x, 0) / near.length : position.get(slot.key)!] as const;
      }));
      rows[y]!.sort((a, b) => wish.get(a.key)! - wish.get(b.key)!);
      place(rows[y]!);
    }
  }
  return { rows, routes };
}
