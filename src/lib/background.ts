import { createLogger, serializeError } from "@/lib/logger";

const log = createLogger("background");

/**
 * Runs work that must not delay or fail the request that caused it (Telegram,
 * webhooks). Rejections are logged here instead of crashing the process.
 */
export function background(name: string, task: () => Promise<unknown>) {
  void task().catch((error) => log.error(`${name} failed`, { err: serializeError(error) }));
}
