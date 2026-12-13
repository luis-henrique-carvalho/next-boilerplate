# Spec: Production Readiness, Legal Pages, SEO, Migrations & Docs

Status: ready-for-agent

## Problem Statement

Before cloning `Next-Boilerplate` as a production-ready SaaS boilerplate, several operational and launch essentials are missing:
1. Error boundaries (`error.tsx`, `global-error.tsx`) do not exist, so unhandled runtime errors fall back to Next.js's bare default error screen.
2. Public legal pages (`/[locale]/terms` and `/[locale]/privacy`) do not exist, even though Google OAuth verification and Stripe Checkout require live Terms of Service and Privacy Policy URLs.
3. SEO fundamentals (`src/app/robots.ts`, `src/app/sitemap.ts`, OpenGraph/Twitter metadata) are absent.
4. Drizzle has `drizzle.config.ts` configured, but no versioned SQL migrations exist under `drizzle/` yet.
5. There is no root `README.md` documenting architecture, local services (`docker-compose.yml`), environment variables, Stripe/Inngest/S3 setup, testing, and deployment.

## Solution

Add localized error boundaries, localized Terms and Privacy boilerplate pages linked from Landing and Auth screens, dynamic `robots.ts` and `sitemap.ts` with OpenGraph/Twitter metadata, versioned Drizzle SQL migrations generated against the complete schema, and a thorough root `README.md`.

## User Stories

1. As a visitor or authenticated user encountering an unexpected runtime error, I want a localized, branded error boundary with a safe retry button and link back home, so that crashes feel recoverable and consistent with the app design.
2. As a visitor evaluating the service or configuring OAuth/Stripe compliance, I want localized `/[locale]/terms` and `/[locale]/privacy` routes linked in the footer and auth flows, so that legal placeholders are ready to customize per product.
3. As a site owner deploying to production, I want `robots.txt`, `sitemap.xml`, and OpenGraph/Twitter metadata configured automatically from `NEXT_PUBLIC_APP_URL`, so that public pages are crawlable and share cleanly.
4. As a developer cloning the repository, I want generated Drizzle migrations (`drizzle/`) and a clear `README.md` covering setup, scripts, local Postgres/VersityGW/Inngest/Stripe dev commands, and verification, so that onboarding takes minutes.

## Implementation Decisions

- **Error Boundaries**:
  - Add `src/app/[locale]/error.tsx` and `src/app/[locale]/(app)/error.tsx` (`"use client"`, localized via `Common` / `Errors` messages, Shadcn `Card` / `Button` retry via `reset()` + link to `/`).
  - Add `src/app/global-error.tsx` (root-level fallback with inline minimal styling and reload action when the root layout itself fails).
- **Legal Pages (`/terms` and `/privacy`)**:
  - Add `src/app/[locale]/terms/page.tsx` and `src/app/[locale]/privacy/page.tsx` as public localized Server Components using `messages/{en,pt-BR}/legal.json` (register `"Legal"` in `src/i18n/messages.ts`).
  - Link both pages in the Landing footer (`src/app/[locale]/page.tsx`) and subtle legal notice under Auth forms (`sign-up` / `sign-in`). Keep legal copy clearly structured as generic SaaS boilerplate sections ready for project customization.
- **SEO & Metadata**:
  - Add `src/app/robots.ts` (allowing public localized routes and disallowing `/api/`, `/[locale]/dashboard`, `/[locale]/profile`, `/[locale]/billing`).
  - Add `src/app/sitemap.ts` emitting localized URLs (`/en`, `/pt-BR`, `/en/terms`, `/pt-BR/terms`, `/en/privacy`, `/pt-BR/privacy`) with `alternates.languages` based on `NEXT_PUBLIC_APP_URL`.
  - Enhance `generateMetadata` in `src/app/[locale]/layout.tsx` with `metadataBase`, `openGraph`, `twitter`, and `alternates.languages`.
- **Drizzle Migrations**:
  - Run `pnpm db:generate` once final schema changes (`stripe-billing`, etc.) are landed so `drizzle/` contains clean baseline/versioned SQL migrations and `meta/` journal, and document `pnpm db:migrate` / `pnpm db:push` in `package.json` & `README.md`.
- **Root `README.md`**:
  - Document: Tech stack, Folder structure (`docs/agents/architecture.md` summary), Quick Start (`cp .env.example .env`, `pnpm db:up`, `pnpm db:push`/`migrate`, `pnpm dev`, `pnpm inngest:dev`), Stripe CLI webhook forwarding, VersityGW local S3 console, Inngest `step.ai` configuration, i18n workflow, and Test/Verification commands (`./.agents/scripts/verify.sh --e2e`).

## Testing Decisions

- **Unit (`Vitest` `node`)**: Test `robots()` and `sitemap()` output URLs, localized alternates, and disallowed private prefixes; `src/i18n/routing.test.ts` verifies `legal.json` and `errors` key parity between `en` and `pt-BR`.
- **Client UI (`jsdom` + Testing Library)**: Test `[locale]/error.tsx` renders localized fallback and invokes `reset()` when clicking the retry button.
- **End-to-End (`Playwright`)**: Verify `/en/terms`, `/pt-BR/terms`, `/en/privacy`, `/pt-BR/privacy`, `/robots.txt`, and `/sitemap.xml` return HTTP `200`, render localized titles, and preserve zero horizontal overflow on desktop & mobile.

## Out of Scope

- CMS-backed legal document editor or cookie consent banner engine (can be added per jurisdiction/project).
- Automated CI/CD GitHub Actions deployment workflows specific to a hosting vendor.
- Product-specific branding assets or marketing copy beyond generic SaaS boilerplate placeholders.
