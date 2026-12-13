# Spec: Parameterized App Branding (`Next-Boilerplate`)

Status: ready-for-agent

## Problem Statement

The boilerplate currently hardcodes `"Next-Boilerplate"` / `"next-boilerplate"` / `"next-boilerplate"` across auth config, transactional emails, OpenTelemetry `serviceName`, Inngest client ID, SEO metadata, i18n JSON catalogs (`messages/en/*.json`, `messages/pt-BR/*.json`), Docker Compose services/volumes, Grafana provisioning, CI, and docs. Starting a new project requires hunting down 100+ occurrences manually.

## Solution

1. **Runtime Single Source of Truth (`app-config`)**: Introduce a client/server-safe `app-config` module in `src/lib/shared/` defaulting to `"Next-Boilerplate"` (slug `next-boilerplate`, DB `next_boilerplate`) and overridable via `NEXT_PUBLIC_APP_NAME`. Parameterize all i18n message catalogs with `{appName}` (and legal contact placeholders) so runtime UI, metadata, auth, emails, Inngest, and OTel derive from one central configuration.
2. **One-Command Project Bootstrap (`pnpm app:rename`)**: Add a CLI script (`app:rename` in `package.json`) that updates `app-config`, `package.json`, `.env.example`, Docker Compose files, Grafana provisioning/dashboard, CI, Playwright/test DB defaults, and active docs in one command when cloning for a new project.
3. **Full Rename to `Next-Boilerplate`**: Apply the new branding (`Next-Boilerplate` / `next-boilerplate` / `next_boilerplate`) across the entire codebase, infra, docs, and historical `.scratch/` specs.

## User Stories

1. As a developer cloning the boilerplate, I want the default app name to be `Next-Boilerplate` (`next-boilerplate` slug, `next_boilerplate` DB), with all UI, emails, metadata, Docker, Grafana, and docs consistent.
2. As a developer customizing the app name at runtime, I want `NEXT_PUBLIC_APP_NAME` (or editing `app-config`) to update UI headings, titles, copyright, auth emails, welcome emails, and default OTel service name automatically.
3. As a developer starting a brand-new product from this template, I want to run `pnpm app:rename "My Product"` so static infra identifiers (`package.json`, Docker containers/volumes/DB, Grafana dashboard, `.env.example`, CI) are renamed cleanly in one step.

## Implementation Decisions

- **Ticket 01 (`app-config` + Runtime & i18n Parameterization)**:
  - Create `src/lib/shared/app-config.ts` (+ unit tests) with `DEFAULT_APP_NAME = "Next-Boilerplate"`, `toAppSlug()`, `toDbName()`, and `getAppConfig()`.
  - Wire `auth.server.ts`, `transport.server.ts`, `welcome.server.ts`, `api/emails/send/route.ts`, `observability.config.ts`, `inngest/client.ts`, `app/[locale]/layout.tsx`, and `app/global-not-found.tsx` to `getAppConfig()`.
  - Parameterize `messages/en/*.json` and `messages/pt-BR/*.json` with `{appName}` (and `{legalEmail}`/`{privacyEmail}` in `legal.json`) and pass `{ appName }` in every caller (`t(...)`, `generateMetadata`, `auth-emails.server.ts`, etc.).
  - Update affected unit/integration/E2E tests (`e2e/auth-i18n.spec.ts`, etc.) and verify with `./.agents/scripts/verify.sh --quick`.
- **Ticket 02 (`pnpm app:rename` CLI + Infra/Grafana/CI/Docs/Historical `.scratch/` Rename)**:
  - Create `scripts/rename-app.mjs` (+ unit test) and expose `"app:rename": "node scripts/rename-app.mjs"` in `package.json`.
  - Rename all infra/config/Grafana/CI/test-utils/docs and historical `.scratch/` occurrences from `Next-Boilerplate` / `next-boilerplate` / `next-boilerplate` to `Next-Boilerplate` / `next-boilerplate` / `next_boilerplate` (updating `docker/observability/grafana/provisioning/` and `dashboards/` filenames cleanly).
  - Verify `docker compose config --quiet` and `./.agents/scripts/verify.sh --e2e`.

## Testing Decisions

- Unit tests cover `app-config` slug/DB derivation and `NEXT_PUBLIC_APP_NAME` overrides, plus `rename-app` CLI transformation logic.
- Full `./.agents/scripts/verify.sh --e2e` validates `i18n/routing.test.ts` parity, Vitest unit/integration suites, production build, and Playwright E2E with the new `Next-Boilerplate` branding.

## Out of Scope

- Changing local `.env` or running `docker compose down -v` on the user's live dev database volume automatically (documented for the user to run if desired).
