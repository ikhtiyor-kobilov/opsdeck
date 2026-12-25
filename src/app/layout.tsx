import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import "@fontsource-variable/ibm-plex-sans/wdth.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./globals.css";
import { resolveLocale } from "@/lib/i18n";
import { DENSITIES, EFFECTS } from "@/lib/preferences";
import { getSettings } from "@/lib/settings";
import { DENSITY_COOKIE, EFFECTS_COOKIE, THEME_SCRIPT } from "@/lib/theme";

export async function generateMetadata(): Promise<Metadata> {
  const { workspaceName } = await getSettings();
  const name = workspaceName || "OpsCraft";
  return {
    metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
    title: { default: name, template: `%s | ${name}` },
    description: "Tasks, notes, runbooks and documentation for DevOps, SRE and system administrators.",
    applicationName: "OpsCraft",
    icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }] },
    manifest: "/manifest.webmanifest",
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#0b0d10",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [locale, jar, settings] = await Promise.all([resolveLocale(), cookies(), getSettings()]);
  // The cookies mirror the account's preferences, so the first paint already has them.
  const effects = EFFECTS.find((value) => value === jar.get(EFFECTS_COOKIE)?.value) ?? settings.effects;
  const density = DENSITIES.find((value) => value === jar.get(DENSITY_COOKIE)?.value) ?? DENSITIES[0];
  return (
    <html lang={locale} data-effects={effects} data-density={density} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-canvas text-ink">{children}</body>
    </html>
  );
}
