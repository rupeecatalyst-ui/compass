import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";
import { isStagingSurfaceFromEnv } from "@/lib/staging-surface";

export default function robots(): MetadataRoute.Robots {
  const base = siteConfig.url.replace(/\/$/, "");

  if (isStagingSurfaceFromEnv()) {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
