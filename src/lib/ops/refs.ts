import { sql } from "drizzle-orm";
import { db } from "@/db";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Draws the next id up front so the human reference (TSK-1042) can embed it in one insert. */
export async function nextRef(tx: Tx, table: "tasks" | "changes", prefix: string) {
  const result = await tx.execute<{ id: number }>(sql`select nextval(pg_get_serial_sequence(${table}, 'id'))::int as id`);
  const id = Number(result.rows[0]!.id);
  return { id, ref: `${prefix}-${1000 + id}` };
}
