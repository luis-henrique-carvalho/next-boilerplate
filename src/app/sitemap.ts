import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { getAppUrl } from "@/lib/shared/app-url";

const PUBLIC_SUBPATHS = ["", "/terms", "/privacy"] as const;

/**
 * Dynamic sitemap.xml listing localized public routes with hreflang alternates.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getAppUrl();

  return PUBLIC_SUBPATHS.flatMap((subpath) => {
    const languages = Object.fromEntries(
      routing.locales.map((locale) => [
        locale,
        `${baseUrl}/${locale}${subpath}`,
      ]),
    );

    return routing.locales.map((locale) => ({
      url: `${baseUrl}/${locale}${subpath}`,
      changeFrequency: subpath === "" ? "weekly" : "monthly",
      priority: subpath === "" ? 1 : 0.5,
      alternates: {
        languages,
      },
    }));
  });
}
