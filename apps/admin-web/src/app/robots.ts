import type { MetadataRoute } from "next";

/** ADR-002: the admin origin is never crawled. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
