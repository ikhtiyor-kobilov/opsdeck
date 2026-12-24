import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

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

/** Constant-time comparison for bearer tokens and shared secrets. */
export function secretsMatch(provided: string | null | undefined, expected: string | null | undefined): boolean {
  if (!provided || !expected) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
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
