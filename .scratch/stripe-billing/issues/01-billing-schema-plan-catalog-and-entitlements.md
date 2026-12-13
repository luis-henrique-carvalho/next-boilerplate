# 01: Billing Schema, Server Plan Catalog & Entitlement Queries

**What to build:** Add `subscription` and `stripeWebhookEvent` tables to PostgreSQL via Drizzle (linked by `userId` with cascade deletion, `trialUsed` tracking, and Stripe identifiers), define a server-side `Plan` catalog (`Free` and `Pro` monthly/annual mapped to `STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_ANNUAL_PRICE_ID`, and `STRIPE_TRIAL_DAYS`), and expose cached DAL entitlement queries returning safe `Subscription` and trial-eligibility DTOs.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Drizzle schema defines `subscription` and `stripeWebhookEvent` tables with unique constraints, cascade deletes, and Drizzle relations
- [x] Server-side `Plan` catalog resolves Stripe price IDs and `STRIPE_TRIAL_DAYS` (`0` = disabled, `> 0` = N days) strictly on the server without accepting raw client `priceId` values
- [x] Cached DAL queries (`getUserEntitlement` / `hasActiveProSubscription` / `isTrialEligible`) return safe minimal DTOs for Server Components and Server Actions
- [x] Unit tests validate Zod billing schemas, trial-days parsing, and entitlement helpers, and Postgres integration tests verify schema constraints and entitlement queries
