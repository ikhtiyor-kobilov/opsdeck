import type { MetadataRoute } from "next";

/** Lets a phone or tablet keep the console on its home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OpsCraft",
    short_name: "OpsCraft",
    start_url: "/",
    display: "standalone",
    background_color: "#0b0d10",
    theme_color: "#0b0d10",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
