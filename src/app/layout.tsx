import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

const appUrl = process.env.APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "OpsDeckBook — self-hosted incident & runbook console",
    template: "%s · OpsDeckBook",
  },
  description:
    "Self-hosted, Dockerized operations console: runbooks, incident command, service health, on-call rotations and audit trail in one place.",
  applicationName: "OpsDeckBook",
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }] },
  keywords: ["runbook", "incident response", "on-call", "SRE", "self-hosted", "opsdeckbook"],
  authors: [{ name: "OpsDeckBook" }],
  openGraph: {
    title: "OpsDeckBook",
    description: "Self-hosted incident & runbook console for engineering teams.",
    type: "website",
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#05070e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh bg-canvas text-ink antialiased">{children}</body>
    </html>
  );
}
