import type { MetadataRoute } from "next";
import { isStagingSurfaceFromEnv } from "@/lib/staging-surface";

export default function robots(): MetadataRoute.Robots {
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
  };
}
