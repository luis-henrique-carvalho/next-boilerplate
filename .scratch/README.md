# Boilerplate Completion Roadmap

Execution index for `.scratch/` specs and vertical-slice tickets, preserving `<feature-slug>` directory names to match `feat/<feature-slug>` branches and `.worktrees/<feature-slug>`.

> **Verification constraint:** Multiple worktrees may edit code concurrently, but run `./.agents/scripts/verify.sh` (Vitest Postgres integration and Playwright E2E) **one worktree at a time**, as `postgres-test` binds host port `5437`.

---

## Completed Baseline

| Order | Spec | Branch | Status | Summary |
|---|---|---|---|---|
| 0 | [auth-i18n](./auth-i18n/spec.md) | `feat/auth-i18n` | `done` | Better Auth + Google OAuth, EN/PT-BR i18n, auth blocks, protected dashboard shell |

---

## Wave 1 — Foundation & Core Infrastructure *(up to 3 in parallel)*

| Order | Spec | Branch | Depends On | Tickets |
|---|---|---|---|---|
| 1 | [account-security](./account-security/spec.md) | `feat/account-security` | — | [01](./account-security/issues/01-harden-utility-apis-and-healthcheck.md), [02](./account-security/issues/02-active-sessions-and-connected-accounts.md), [03](./account-security/issues/03-self-service-account-deletion.md) |
| 2 | [s3-storage](./s3-storage/spec.md) | `feat/s3-storage` | Optional `/api/health` hook from `account-security` #01 | [01](./s3-storage/issues/01-local-versitygw-and-storage-helpers.md), [02](./s3-storage/issues/02-profile-avatar-upload-and-streaming.md) |
| 3 | [ai-inngest](./ai-inngest/spec.md) | `feat/ai-inngest` | — | [01](./ai-inngest/issues/01-inngest-step-ai-provider-and-job.md), [02](./ai-inngest/issues/02-authenticated-ai-trigger-action.md) |

---

## Wave 2 — Billing & Localized Workflows *(2 in parallel, after Wave 1)*

| Order | Spec | Branch | Depends On | Tickets |
|---|---|---|---|---|
| 4 | [stripe-billing](./stripe-billing/spec.md) | `feat/stripe-billing` | `account-security` #03 (`beforeDelete` hook) | [01](./stripe-billing/issues/01-billing-schema-plan-catalog-and-entitlements.md), [02](./stripe-billing/issues/02-checkout-portal-actions-and-billing-page.md), [03](./stripe-billing/issues/03-idempotent-webhook-sync-and-delete-cleanup.md), [04](./stripe-billing/issues/04-landing-pricing-and-dashboard-plan-card.md) |
| 5 | [dashboard-i18n-workflows](./dashboard-i18n-workflows/spec.md) | `feat/dashboard-i18n-workflows` | — | [01](./dashboard-i18n-workflows/issues/01-localize-dashboard-widgets.md), [02](./dashboard-i18n-workflows/issues/02-welcome-email-templates-and-inngest-hook.md) |

---

## Wave 3 — Production Readiness *(sequential, last)*

| Order | Spec | Branch | Depends On | Tickets |
|---|---|---|---|---|
| 6 | [production-readiness](./production-readiness/spec.md) | `feat/production-readiness` | `stripe-billing` #01 (final Drizzle schema before generating migrations) | [01](./production-readiness/issues/01-error-boundaries-and-legal-pages.md), [02](./production-readiness/issues/02-seo-robots-sitemap-and-metadata.md), [03](./production-readiness/issues/03-drizzle-migrations-and-readme.md) |

---

## Wave 4 — Structured Observability *(foundation #01 first, then parallel #02–#06)*

| Order | Spec | Branch | Depends On | Tickets |
|---|---|---|---|---|
| 7 | [observability](./observability/spec.md) | `feat/observability` | `production-readiness` | [01](./observability/issues/01-observability-core-logger-and-correlation.md), [02](./observability/issues/02-client-error-reporting-and-ingestion-api.md), [03](./observability/issues/03-local-otel-docker-profile-and-docs.md), [04](./observability/issues/04-auth-email-health-and-db-observability.md), [05](./observability/issues/05-billing-and-s3-observability.md), [06](./observability/issues/06-inngest-and-ai-correlation.md) |
| 8 | [lib-structure](./lib-structure/spec.md) | `feat/lib-structure` | — | [01](./lib-structure/issues/01-consolidate-lib-auth.md), [02](./lib-structure/issues/02-consolidate-email-billing-shared.md) |
| 9 | [app-branding](./app-branding/spec.md) | `feat/app-branding` | — | [01](./app-branding/issues/01-central-app-config-and-i18n.md), [02](./app-branding/issues/02-rename-cli-and-infra-branding.md) |
