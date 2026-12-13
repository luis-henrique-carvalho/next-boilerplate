# 05: Billing (Stripe) and S3 Storage Observability Instrumentation

**What to build:** Replace Stripe `console.error` calls with structured error logging, trace Stripe Checkout, Customer Portal, and idempotent webhook synchronization (`/api/webhooks/stripe`) with safe `Subscription` metadata, and instrument `StorageObject` S3 operations, avatar streaming (`/api/storage/avatar/[...key]`), and currently silent catch blocks across billing and profile avatar actions.

**Blocked by:** 01: Dual-Provider Observability Core, Structured Logger, and Request Correlation

**Status:** done

- [x] Stripe customer, checkout, portal, and billing Server Action failures emit structured error logs with `userId`, `interval`, and `stripeCustomerId` (never logging secrets or signatures)
- [x] `/api/webhooks/stripe` uses `withObservability` and wraps `syncStripeWebhookEvent` in a span capturing `stripeEventId`, `stripeEventType`, `duplicate`, and `Subscription` outcome
- [x] S3 storage operations (`upload`, `read`, `delete`, `health`) and avatar HTTP streaming (`/api/storage/avatar/[...key]`) emit spans and structured logs on failure, including previously swallowed catches in `checkStorageHealth`, `loadStorageObjectSafe`, and replaced-avatar cleanup
- [x] Vitest integration tests cover Stripe webhook/billing error logging and S3/avatar failure instrumentation without regressions
