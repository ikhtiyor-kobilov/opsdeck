import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";

/**
 * Same-origin verification for state-changing requests.
 *
 * Cookies are `SameSite=Lax`, which already blocks most cross-site POSTs, but
 * checking the Origin/Sec-Fetch-Site headers closes the remaining gap
 * (older browsers, subdomain-based attacks, non-browser clients).
 */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  // "same-origin" is the only value the browser sets for a genuine
  // same-origin request. "same-site" also covers sibling subdomains
  // (a.example.com -> b.example.com), which must NOT be auto-trusted, so it
  // falls through to the Origin/Host comparison below like anything else.
  if (site === "same-origin") return true;
  if (site === "none") {
    // Top-level navigation with no origin (e.g. some clients): only allow
    // when an Origin header is absent, which curl/CI integrations do.
    return request.headers.get("origin") === null;
  }

  const origin = request.headers.get("origin");
  if (!origin) return true; // non-browser client (curl, CI, scripts)
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost ?? request.headers.get("host");
    return Boolean(host) && originHost === host;
  } catch {
    return false;
  }
}

export function assertSameOrigin(request: Request) {
  if (!isSameOrigin(request)) {
    throw Object.assign(new Error("Cross-origin request blocked"), { status: 403 });
  }
}

/* -------------------------------------------------------------- signatures */

export function signPayload(secret: string, payload: string) {
  return `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

export function verifySignature(secret: string, payload: string, signature: string) {
  const expected = Buffer.from(signPayload(secret, payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}

export function newToken(bytes = 24) {
  return randomBytes(bytes).toString("hex");
}

/* ------------------------------------------------------------ rate limiting */

// Shared in-process limiter (documented single-instance limitation — see
// DEPLOYMENT.md). Buckets are namespaced so unrelated call sites (login
// password, TOTP code, etc.) never collide on the same key.
const globalForRateLimit = globalThis as typeof globalThis & {
  __opsdeckRateBuckets?: Map<string, Map<string, { count: number; resetAt: number }>>;
  __opsdeckRatePruneTimer?: ReturnType<typeof setInterval>;
};

const buckets = globalForRateLimit.__opsdeckRateBuckets ?? new Map<string, Map<string, { count: number; resetAt: number }>>();
globalForRateLimit.__opsdeckRateBuckets = buckets;

if (!globalForRateLimit.__opsdeckRatePruneTimer) {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const bucket of buckets.values()) {
      for (const [key, entry] of bucket) {
        if (entry.resetAt < now) bucket.delete(key);
      }
    }
  }, 60_000);
  if (typeof timer.unref === "function") timer.unref();
  globalForRateLimit.__opsdeckRatePruneTimer = timer;
}

/** `true` once `key` has made more than `max` calls to `bucket` within `windowMs`. */
export function isRateLimited(bucket: string, key: string, max: number, windowMs: number): boolean {
  const scope = buckets.get(bucket) ?? new Map<string, { count: number; resetAt: number }>();
  buckets.set(bucket, scope);

  const now = Date.now();
  const entry = scope.get(key);
  if (!entry || entry.resetAt < now) {
    scope.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

export function clearRateLimit(bucket: string, key: string): void {
  buckets.get(bucket)?.delete(key);
}

/* ------------------------------------------------------------ password policy */

export function passwordIssues(password: string, email?: string) {
  const issues: string[] = [];
  if (password.length < 10) issues.push("at least 10 characters");
  if (!/[a-z]/.test(password)) issues.push("a lowercase letter");
  if (!/[A-Z]/.test(password)) issues.push("an uppercase letter");
  if (!/[0-9]/.test(password)) issues.push("a number");
  if (email && password.toLowerCase().includes(email.toLowerCase().split("@")[0]!)) {
    issues.push("must not contain your email handle");
  }
  return issues;
}
