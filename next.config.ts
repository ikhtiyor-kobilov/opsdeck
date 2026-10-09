import type { NextConfig } from "next";

/**
 * Content-Security-Policy tuned for a Next.js App Router deployment without a
 * nonce-injecting middleware: styles and bootstrap scripts must be allowed
 * inline, everything else is locked to same-origin. No external origins are
 * used anywhere in OpsDeckBook (fonts are self-hosted via fontsource).
 */
const servedOverHttps = (process.env.APP_URL ?? "").startsWith("https://");

const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "connect-src 'self'",
  "manifest-src 'self'",
  // Only tells the browser to upgrade sub-resource requests when a TLS
  // front-end is actually in place — otherwise it forces https:// loads
  // for CSS/JS over a plain-HTTP deployment, which just fail to connect.
  ...(servedOverHttps ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The Docker image builds with NEXT_OUTPUT_STANDALONE=1 to emit a minimal
  // server bundle that runs as `node server.js` inside the container.
  output: process.env.NEXT_OUTPUT_STANDALONE === "1" ? "standalone" : undefined,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Content-Security-Policy", value: csp },
        ],
      },
      {
        source: "/api/(.*)",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
      },
    ];
  },
};

export default nextConfig;
