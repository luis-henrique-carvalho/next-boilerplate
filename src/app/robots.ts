import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { getAppUrl } from "@/lib/shared/app-url";

const PRIVATE_LOCALE_SEGMENTS = ["/dashboard", "/profile", "/billing"] as const;

/**
 * Dynamic robots.txt allowing localized public pages and blocking API and private app routes.
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl = getAppUrl();
  const privatePaths = routing.locales.flatMap((locale) =>
    PRIVATE_LOCALE_SEGMENTS.map((segment) => `/${locale}${segment}`),
  );

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...privatePaths],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
