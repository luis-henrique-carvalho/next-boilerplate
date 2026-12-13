# 03: Idempotent Stripe Webhook Sync & Account-Delete Cancellation

**What to build:** Implement verified, idempotent Stripe webhook handling (`checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`) persisting `Subscription` state and `trialUsed` into PostgreSQL via `stripeWebhookEvent` deduplication, and wire `cancelUserSubscriptionOnAccountDelete` into `account-security`'s `beforeDelete` hook so active/trialing subscriptions are cancelled before deleting a `User`.

**Blocked by:** 01: Billing Schema, Server Plan Catalog & Entitlement Queries (and wires into `account-security` 03 `beforeDelete` hook)

**Status:** done

- [x] Stripe webhook route verifies `STRIPE_WEBHOOK_SECRET` signatures (`400` on invalid signature) and skips already-processed `event.id` values idempotently via `stripeWebhookEvent`
- [x] Subscription lifecycle events update `planKey`, `billingInterval`, `status`, `trialEndsAt`, `currentPeriodEnd`, `cancelAtPeriodEnd`, and latch `trialUsed = true` permanently once a trial starts
- [x] Account deletion invokes `cancelUserSubscriptionOnAccountDelete` inside `beforeDelete`, cancelling active/trialing Stripe subscriptions and aborting user deletion cleanly if Stripe cancellation fails
- [x] Postgres integration tests verify idempotent replay, full lifecycle state transitions (`trialing` -> `active` -> `past_due` -> `canceled`), and account-deletion cancellation guard
