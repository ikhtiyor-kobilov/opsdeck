/**
 * Minimal structured logger. One JSON object per line on stdout/stderr so
 * `docker compose logs`, Loki, Vector or any log shipper can parse fields
 * without regexes. LOG_LEVEL=debug|info|warn|error (default info).
 */

type Level = "debug" | "info" | "warn" | "error";

const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function threshold(): number {
  const raw = (process.env.LOG_LEVEL ?? "info").toLowerCase() as Level;
  return ORDER[raw] ?? ORDER.info;
}

export function serializeError(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }
  return { message: String(error) };
}

function write(level: Level, scope: string, message: string, fields?: Record<string, unknown>) {
  if (ORDER[level] < threshold()) return;
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    scope,
    msg: message,
    ...fields,
  });
  if (level === "error" || level === "warn") process.stderr.write(`${line}\n`);
  else process.stdout.write(`${line}\n`);
}

export function createLogger(scope: string) {
  return {
    debug: (message: string, fields?: Record<string, unknown>) => write("debug", scope, message, fields),
    info: (message: string, fields?: Record<string, unknown>) => write("info", scope, message, fields),
    warn: (message: string, fields?: Record<string, unknown>) => write("warn", scope, message, fields),
    error: (message: string, fields?: Record<string, unknown>) => write("error", scope, message, fields),
  };
}
