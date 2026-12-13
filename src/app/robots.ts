import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/site-url";

const DISALLOWED = [
  "/api/",
  "/settings/",
  "/studio",
  "/library",
  "/upload",
  "/history",
  "/subscriptions",
  "/saved",
  "/auth/",
];

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = await getSiteUrl();
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: DISALLOWED }],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
