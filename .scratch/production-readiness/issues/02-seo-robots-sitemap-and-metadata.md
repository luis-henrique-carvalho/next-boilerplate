# 02: SEO Metadata (robots.txt, sitemap.xml, OpenGraph/Twitter)

**What to build:** Add Next.js `robots.ts` and `sitemap.ts` driven by `NEXT_PUBLIC_APP_URL` (disallowing `/api/` and private `/[locale]/{dashboard,profile,billing}` routes while listing localized public pages with `alternates.languages`), and enrich localized layout `generateMetadata` with `metadataBase`, OpenGraph, Twitter card, and alternate language tags.

**Blocked by:** 01: Localized Error Boundaries & Public Legal Pages (/terms, /privacy)

**Status:** done

- [x] `/robots.txt` allows public routes and disallows `/api/`, `/en/dashboard`, `/pt-BR/dashboard`, `/en/profile`, `/pt-BR/profile`, `/en/billing`, and `/pt-BR/billing`
- [x] `/sitemap.xml` lists localized public routes (`/`, `/terms`, `/privacy` across `en` and `pt-BR`) with `alternates.languages` derived from `NEXT_PUBLIC_APP_URL`
- [x] Localized layout metadata defines `metadataBase`, `alternates.languages`, `openGraph`, and `twitter` tags cleanly
- [x] Unit tests verify `robots()` and `sitemap()` output, and Playwright E2E verifies `/robots.txt` and `/sitemap.xml` return HTTP `200`
