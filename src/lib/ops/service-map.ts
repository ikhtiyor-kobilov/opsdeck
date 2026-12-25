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
