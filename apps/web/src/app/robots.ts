import type { MetadataRoute } from "next";
import { getAppBaseUrl } from "@/config/env";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const base = getAppBaseUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/login", "/api/", "/checkout", "/order/", "/saved"] },
    sitemap: base ? `${base}/sitemap.xml` : undefined,
  };
}
