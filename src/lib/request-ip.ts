/**
 * Client IP resolution that cannot be spoofed by default.
 *
 * `X-Forwarded-For` is a client-controlled header: anyone can send
 * `X-Forwarded-For: 1.2.3.4` and, if trusted blindly, rotate it on every
 * request to defeat per-IP rate limiting. It is only meaningful when a proxy
 * we control appends to it.
 *
 * TRUST_PROXY:
 *   unset / "false" / "0" → ignore forwarding headers entirely
 *   "true" / "1"          → exactly one trusted proxy in front (Caddy, Nginx, ALB)
 *   "<n>"                 → n trusted proxy hops
 *
 * With n trusted hops the real client is the n-th address from the RIGHT of
 * X-Forwarded-For — everything left of it was supplied by the client.
 */

export function trustedProxyHops(raw = process.env.TRUST_PROXY): number {
  if (!raw) return 0;
  const value = raw.trim().toLowerCase();
  if (value === "true") return 1;
  if (value === "false") return 0;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 10) : 0;
}

export function clientIpFrom(
  headers: { get(name: string): string | null },
  hops = trustedProxyHops(),
): string {
  if (hops > 0) {
    const chain = (headers.get("x-forwarded-for") ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (chain.length > 0) {
      const index = Math.max(0, chain.length - hops);
      return chain[index] ?? "unknown";
    }
    const realIp = headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
  }
  // Next.js does not expose the socket address to route handlers; without a
  // trusted proxy every caller shares one bucket, which fails closed.
  return "direct";
}
