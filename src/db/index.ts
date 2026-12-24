import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const globalForDb = globalThis as typeof globalThis & { __opscraftPool?: Pool };

function createPool() {
  const max = Number.parseInt(process.env.DB_POOL_MAX ?? "", 10);
  const created = new Pool({
    connectionString: databaseUrl,
    // One connection is held permanently by the scheduler leader.
    max: Number.isFinite(max) && max >= 2 ? max : 10,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
  });
  // Without a listener an idle connection dropped by Postgres (restart,
  // failover) is an unhandled "error" event and takes the process down.
  created.on("error", (error) => {
    process.stderr.write(`${JSON.stringify({ ts: new Date().toISOString(), level: "warn", scope: "db", msg: "idle connection lost", error: error.message })}\n`);
  });
  return created;
}

export const pool = (globalForDb.__opscraftPool ??= createPool());

export const db = drizzle(pool);
