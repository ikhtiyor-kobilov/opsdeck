import type { MetadataRoute } from "next";

/** OpsCraft is a private, self-hosted console — keep crawlers out entirely. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", disallow: "/" }],
  };
}
