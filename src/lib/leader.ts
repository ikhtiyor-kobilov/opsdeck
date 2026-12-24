import type { PoolClient } from "pg";
import { pool } from "@/db";
import { createLogger } from "@/lib/logger";

/**
 * Leader election for background work (sweeps, Telegram polling, paging).
 *
 * Every replica runs the scheduler loop, but only the one holding a
 * session-level Postgres advisory lock actually does the work. The lock lives
 * on a dedicated pooled connection: if that replica crashes or loses its
 * connection, Postgres releases the lock automatically and another replica
 * acquires it on its next attempt. No Redis, no extra service.
 */

const LOCK_KEY = 0x0d5d_ec4b; // stable app-wide key ("opsdeck")
const RETRY_MS = 15_000;
const log = createLogger("leader");

const state = globalThis as typeof globalThis & {
  __opsdeckLeaderClient?: PoolClient | null;
  __opsdeckLeaderLastAttempt?: number;
  __opsdeckLeaderAcquiring?: Promise<boolean> | null;
};

function release(reason: string) {
  const client = state.__opsdeckLeaderClient;
  state.__opsdeckLeaderClient = null;
  if (client) {
    log.warn("leadership lost", { reason });
    try {
      client.release(true);
    } catch {
      /* already gone */
    }
  }
}

async function tryAcquire(): Promise<boolean> {
  let client: PoolClient | null = null;
  try {
    client = await pool.connect();
    const result = await client.query<{ locked: boolean }>("select pg_try_advisory_lock($1) as locked", [LOCK_KEY]);
    if (result.rows[0]?.locked) {
      client.on("error", (error) => release(error.message));
      state.__opsdeckLeaderClient = client;
      log.info("acquired scheduler leadership", { pid: process.pid });
      return true;
    }
    client.release();
    return false;
  } catch (error) {
    if (client) client.release(true);
    log.debug("leader election attempt failed", { err: error instanceof Error ? error.message : String(error) });
    return false;
  }
}

/** True when this process currently holds (or just acquired) leadership. */
export async function isLeader(): Promise<boolean> {
  if (process.env.SCHEDULER_DISABLED === "true") return false;
  const held = state.__opsdeckLeaderClient;
  if (held) {
    try {
      await held.query("select 1");
      return true;
    } catch (error) {
      release(error instanceof Error ? error.message : "ping failed");
    }
  }

  const now = Date.now();
  if (state.__opsdeckLeaderAcquiring) return state.__opsdeckLeaderAcquiring;
  if (state.__opsdeckLeaderLastAttempt && now - state.__opsdeckLeaderLastAttempt < RETRY_MS) return false;
  state.__opsdeckLeaderLastAttempt = now;
  state.__opsdeckLeaderAcquiring = tryAcquire().finally(() => {
    state.__opsdeckLeaderAcquiring = null;
  });
  return state.__opsdeckLeaderAcquiring;
}
