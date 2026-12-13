# Spec: Stripe Subscriptions, Free Trial, Webhook & Billing Portal

Status: ready-for-agent

## Problem Statement

`Next-Boilerplate` currently contains only minimal Stripe stubs: `src/app/api/checkout/stripe/route.ts` accepts an arbitrary `priceId` without checking authentication, omits user metadata and `[locale]` prefixes in redirect URLs, and `src/app/api/webhooks/stripe/route.ts` logs `checkout.session.completed` without persisting anything to PostgreSQL. There is no `subscription` schema, no Stripe Customer Portal route, no free trial eligibility tracking, no pricing UI, and no billing management screen.

## Solution

Build a complete, generic SaaS subscription layer using Drizzle ORM and the official `stripe` SDK (`src/features/billing/`). Define a server-side `Plan` catalog (`free` and `pro` monthly/annual mapped via environment variables), persist `Subscription` state and Stripe customer linkage in PostgreSQL, support an env-configurable Free Trial (`STRIPE_TRIAL_DAYS`, granted at most once per `User`), secure checkout and Customer Portal endpoints behind Better Auth sessions, handle Stripe webhooks idempotently, and expose localized Pricing (landing page) and Billing management (`/[locale]/billing` + Dashboard plan badge).

## User Stories

1. As a visitor on `/[locale]`, I want to view localized Pricing cards (`Free` vs `Pro` Monthly/Annual toggle, plus configurable Free Trial badge when enabled) so that I understand available plans before signing up.
2. As an authenticated user, I want to start a Stripe Checkout session for a server-validated `Plan` (`monthly` or `annual`) and automatically receive the configured Free Trial only if I have never had a prior `Subscription`, so that billing terms are fair and cannot be tampered with from the client.
3. As an authenticated user who completes or updates a subscription in Stripe, I want my `Subscription` status (`trialing`, `active`, `past_due`, `canceled`, etc.) and period end date synced automatically to PostgreSQL via verified webhooks, so that the app reflects my entitlement immediately.
4. As an authenticated subscriber on `/[locale]/billing`, I want to see my current `Plan`, renewal/trial dates, and open the Stripe Customer Portal to change plans, update payment methods, or cancel my subscription, so that I have full self-service control.
5. As an authenticated user on `/[locale]/dashboard`, I want to see a summary card of my current `Plan` / `Subscription` status with a direct link to `/[locale]/billing`.

## Implementation Decisions

- **Database Schema (`src/db/schema.ts`)**:
  - Add `stripeCustomerId` (nullable unique `text`) to `user` (or keep in a dedicated `subscription` table with unique `userId` + `stripeCustomerId` — prefer a dedicated `subscription` table with `id`, `userId` unique FK cascading on user delete, `stripeCustomerId` unique, `stripeSubscriptionId` unique nullable, `stripePriceId`, `planKey` (`"free" | "pro"`), `billingInterval` (`"month" | "year" | null`), `status`, `trialUsed` (`boolean` default `false`), `trialEndsAt`, `currentPeriodEnd`, `cancelAtPeriodEnd` (`boolean` default `false`), `createdAt`, `updatedAt`) plus `stripeWebhookEvent` table (`eventId` PK, `type`, `processedAt`) for webhook idempotency.
- **Server-Side Plan Catalog & Entitlements (`src/features/billing/`)**:
  - `billing.plans.ts`: pure mapping of `Plan` keys (`free`, `pro`) and intervals (`month`, `year`) to env vars (`STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_ANNUAL_PRICE_ID`) and `STRIPE_TRIAL_DAYS` (`0` = disabled, `> 0` = N trial days). Never trust raw `priceId` from client requests; accept `{ plan: "pro", interval: "month" | "year" }` validated by Zod (`billing.schemas.ts`).
  - `billing.server.ts` (`import "server-only"`):
    - `createCheckoutSessionForUser({ userId, email, name, locale, interval })`: looks up/creates Stripe Customer (persisting `stripeCustomerId`), checks `subscription.trialUsed` in DB so `trial_period_days` is only attached if `STRIPE_TRIAL_DAYS > 0` and `!trialUsed`, sets `client_reference_id: userId` and `metadata: { userId }`, and uses localized `/${locale}/billing?checkout=success` & `/${locale}/billing?checkout=canceled`.
    - `createPortalSessionForUser({ userId, locale })`: requires existing `stripeCustomerId` and creates a Stripe Billing Portal session returning to `/${locale}/billing`.
    - `syncStripeWebhookEvent(event)`: idempotent transactional handler (`stripeWebhookEvent` insert with `onConflictDoNothing`) processing `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, and `invoice.payment_failed`.
    - `cancelUserSubscriptionOnAccountDelete(userId)`: cancels active/trialing Stripe subscription immediately (wired into `account-security`'s `beforeDelete` hook).
    - `getUserEntitlement(userId)` / `billing-queries.server.ts` (`React.cache`): safe DTO returning active plan, status, trial state, and helper `hasActiveProSubscription`.
- **Server Actions & Webhook API Route (Server-Functions-First per `docs/agents/architecture.md`)**:
  - Replace the unauthenticated `src/app/api/checkout/stripe/route.ts` stub with `"use server"` Server Actions in `src/features/billing/server/billing.actions.ts`:
    - `createCheckoutAction(input)`: checks authenticated session, validates `{ interval }` with Zod, delegates to `createCheckoutSessionForUser`, and returns `{ url }` (or redirects) to Stripe Checkout.
    - `openBillingPortalAction()`: checks authenticated session, delegates to `createPortalSessionForUser`, and returns `{ url }` (or redirects) to Stripe Customer Portal.
  - Keep `src/app/api/webhooks/stripe/route.ts` as the external Stripe webhook Route Handler verifying `STRIPE_WEBHOOK_SECRET` and delegating to `syncStripeWebhookEvent`.
- **UI & Navigation**:
  - Add `/billing` to `PROTECTED_ROUTE_PREFIXES` in `src/proxy.ts` and navigation links in `src/components/app-sidebar.tsx` and `src/components/nav-user.tsx`.
  - Create `src/app/[locale]/(app)/billing/page.tsx` showing current plan/status, trial notice, checkout upgrade buttons (when Free), and Manage Subscription portal button (when subscribed).
  - Add a clean Pricing section (`PricingSection`) to `src/app/[locale]/page.tsx` with Monthly/Annual switch and CTAs routing to `/sign-up` or `/billing`.
  - Add a compact `CurrentPlanCard` in `src/app/[locale]/(app)/dashboard/page.tsx` linked to `/billing`.
  - Add `messages/{en,pt-BR}/billing.json` and register `"Billing"` in `src/i18n/messages.ts` and `(app)/layout.tsx`.

## Testing Decisions

- **Unit (`Vitest` `node`)**: Test `billing.schemas.ts`, plan resolution from env vars, trial-days parsing, and entitlement helpers (`isProActive`, `isTrialEligible`).
- **Database & Webhook Integration (`postgres-test`)**: Test `syncStripeWebhookEvent` idempotency (duplicate `eventId` ignored), subscription lifecycle transitions (`trialing` -> `active` -> `past_due` -> `canceled`), `trialUsed` preservation preventing second trial, and `cancelUserSubscriptionOnAccountDelete` with mocked Stripe client.
- **Server Action & Webhook Boundary (`Vitest` `node`)**: Test `createCheckoutAction` and `openBillingPortalAction` (unauthenticated rejection, invalid interval rejection, and success URL return with mocked Stripe) and `POST /api/webhooks/stripe` (`400` invalid signature, `200` valid event).
- **Client UI & E2E (`Testing Library` + `Playwright`)**: Test Pricing toggle (`month` <-> `year`), unauthenticated redirect on `/[locale]/billing`, and authenticated rendering of `/[locale]/billing` and Dashboard plan card across `en`/`pt-BR`.

## Out of Scope

- Usage-based / metered billing, seat-based team billing, or one-time credit packs.
- Tax calculation rules or invoice PDF generation outside Stripe Hosted Checkout & Customer Portal.
- Product-specific feature paywalls (the boilerplate provides `getUserEntitlement` / `hasActiveProSubscription` helpers for projects to consume).
