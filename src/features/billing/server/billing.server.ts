import "server-only";

import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { db } from "@/db";
import { stripeWebhookEvent, subscription } from "@/db/schema";
import { registerBeforeUserDeleteHook } from "@/features/auth/server/user-delete-cleanup.server";
import {
  getConfiguredTrialDays,
  resolvePlanFromPriceId,
  resolveStripePriceId,
} from "@/features/billing/billing.plans";
import {
  createDefaultFreeEntitlement,
  isProActive,
  isTrialEligible,
  SUBSCRIPTION_STATUSES,
  type BillingInterval,
  type EntitlementDTO,
  type SubscriptionStatus,
} from "@/features/billing/billing.schemas";
import type { AppLocale } from "@/i18n/routing";
import { logger } from "@/lib/observability/logger.server";
import { withSpan } from "@/lib/observability/tracer.server";
import { stripe } from "@/lib/billing/stripe";

export type BillingErrorCode =
  | "PRICE_NOT_CONFIGURED"
  | "NO_STRIPE_CUSTOMER"
  | "ALREADY_SUBSCRIBED"
  | "STRIPE_CHECKOUT_FAILED"
  | "STRIPE_PORTAL_FAILED";

export class BillingError extends Error {
  constructor(
    public readonly code: BillingErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "BillingError";
  }
}

export interface BillingDeps {
  db?: typeof db;
  stripe?: Stripe;
}

type DbExecutor = Pick<typeof db, "select" | "insert" | "update">;

function getAppUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BETTER_AUTH_URL ||
    "http://localhost:3000";
  return raw.replace(/\/$/, "");
}

function normalizeStatus(status: string): SubscriptionStatus | "free" {
  if ((SUBSCRIPTION_STATUSES as readonly string[]).includes(status)) {
    return status as SubscriptionStatus;
  }
  return "free";
}

function toTimestampDate(unixSeconds: number | null | undefined): Date | null {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) {
    return null;
  }
  return new Date(unixSeconds * 1000);
}

function extractPeriodEnd(sub: Stripe.Subscription): Date | null {
  const itemPeriodEnd = sub.items?.data?.[0]?.current_period_end;
  if (typeof itemPeriodEnd === "number") {
    return toTimestampDate(itemPeriodEnd);
  }
  const legacyPeriodEnd = (sub as { current_period_end?: number })
    .current_period_end;
  return toTimestampDate(legacyPeriodEnd);
}

function extractInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const fromParent = invoice.parent?.subscription_details?.subscription;
  if (typeof fromParent === "string") {
    return fromParent;
  }
  if (fromParent && typeof fromParent === "object" && "id" in fromParent) {
    return fromParent.id;
  }
  const legacySub = (
    invoice as { subscription?: string | { id: string } | null }
  ).subscription;
  if (typeof legacySub === "string") {
    return legacySub;
  }
  if (legacySub && typeof legacySub === "object" && "id" in legacySub) {
    return legacySub.id;
  }
  return null;
}

/**
 * Loads a User's safe Subscription entitlement DTO from PostgreSQL.
 */
export async function getEntitlementForUser(
  userId: string,
  deps: Pick<BillingDeps, "db"> = {},
): Promise<EntitlementDTO> {
  const database = deps.db ?? db;
  const trialDays = getConfiguredTrialDays();

  const [row] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, userId))
    .limit(1);

  if (!row) {
    return createDefaultFreeEntitlement(trialDays, false, false);
  }

  const proActive = isProActive(row);
  const isAbandonedCheckout =
    !row.stripeSubscriptionId && row.status === "incomplete";
  const billingInterval =
    row.billingInterval === "month" || row.billingInterval === "year"
      ? row.billingInterval
      : null;

  return {
    planKey: proActive ? "pro" : "free",
    status: isAbandonedCheckout ? "free" : normalizeStatus(row.status),
    billingInterval,
    isPro: proActive,
    isTrialing: row.status === "trialing" && row.planKey === "pro",
    trialEligible: isTrialEligible(row, trialDays),
    trialDays,
    trialEndsAt: row.trialEndsAt ? row.trialEndsAt.toISOString() : null,
    currentPeriodEnd: row.currentPeriodEnd
      ? row.currentPeriodEnd.toISOString()
      : null,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    hasStripeCustomer: isAbandonedCheckout
      ? false
      : Boolean(row.stripeCustomerId),
  };
}

async function ensureStripeCustomerForUser(
  input: {
    userId: string;
    email: string;
    name: string;
    interval?: BillingInterval;
  },
  database: typeof db,
  stripeClient: Stripe,
): Promise<{ stripeCustomerId: string; trialUsed: boolean }> {
  const [existing] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, input.userId))
    .limit(1);

  if (existing?.stripeCustomerId) {
    return {
      stripeCustomerId: existing.stripeCustomerId,
      trialUsed: existing.trialUsed,
    };
  }

  let customer: Stripe.Customer;
  try {
    customer = await stripeClient.customers.create({
      email: input.email,
      name: input.name,
      metadata: { userId: input.userId },
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        userId: input.userId,
        interval: input.interval,
      },
      "Failed to create Stripe customer",
    );
    throw new BillingError(
      "STRIPE_CHECKOUT_FAILED",
      "Failed to create Stripe customer for checkout.",
    );
  }

  await database
    .insert(subscription)
    .values({
      id: randomUUID(),
      userId: input.userId,
      stripeCustomerId: customer.id,
      planKey: "free",
      status: "incomplete",
      trialUsed: false,
      cancelAtPeriodEnd: false,
    })
    .onConflictDoNothing({ target: subscription.userId });

  const [persisted] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, input.userId))
    .limit(1);

  return {
    stripeCustomerId: persisted?.stripeCustomerId ?? customer.id,
    trialUsed: persisted?.trialUsed ?? false,
  };
}

async function executeCheckoutSession(
  input: {
    userId: string;
    email: string;
    name: string;
    locale: AppLocale;
    interval: BillingInterval;
  },
  database: typeof db,
  stripeClient: Stripe,
): Promise<{ url: string; sessionId: string }> {
  const priceId = resolveStripePriceId(input.interval);
  if (!priceId) {
    throw new BillingError(
      "PRICE_NOT_CONFIGURED",
      `Stripe price ID for interval "${input.interval}" is not configured.`,
    );
  }

  const [existing] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, input.userId))
    .limit(1);

  if (existing && isProActive(existing)) {
    throw new BillingError(
      "ALREADY_SUBSCRIBED",
      "User already has an active or trialing Pro subscription.",
    );
  }

  const { stripeCustomerId, trialUsed } = await ensureStripeCustomerForUser(
    input,
    database,
    stripeClient,
  );

  const trialDays = getConfiguredTrialDays();
  const grantTrial = isTrialEligible({ trialUsed }, trialDays);
  const appUrl = getAppUrl();

  let checkoutSession: Stripe.Checkout.Session;
  try {
    checkoutSession = await stripeClient.checkout.sessions.create({
      customer: stripeCustomerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: input.userId,
      metadata: { userId: input.userId },
      subscription_data: {
        metadata: { userId: input.userId },
        ...(grantTrial ? { trial_period_days: trialDays } : {}),
      },
      success_url: `${appUrl}/${input.locale}/billing?checkout=success`,
      cancel_url: `${appUrl}/${input.locale}/billing?checkout=canceled`,
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        userId: input.userId,
        interval: input.interval,
        stripeCustomerId,
      },
      "Failed to create Stripe Checkout session",
    );
    throw new BillingError(
      "STRIPE_CHECKOUT_FAILED",
      "Failed to create Stripe Checkout session.",
    );
  }

  if (!checkoutSession.url) {
    throw new BillingError(
      "STRIPE_CHECKOUT_FAILED",
      "Stripe Checkout session did not return a redirect URL.",
    );
  }

  return { url: checkoutSession.url, sessionId: checkoutSession.id };
}

/**
 * Creates a Stripe Checkout Session for an authenticated User with server-resolved pricing and once-per-user trial.
 */
export async function createCheckoutSessionForUser(
  input: {
    userId: string;
    email: string;
    name: string;
    locale: AppLocale;
    interval: BillingInterval;
  },
  deps: BillingDeps = {},
): Promise<{ url: string; sessionId: string }> {
  const database = deps.db ?? db;
  const stripeClient = deps.stripe ?? stripe;

  return withSpan(
    "billing.checkout_session",
    {
      userId: input.userId,
      interval: input.interval,
    },
    () => executeCheckoutSession(input, database, stripeClient),
  );
}

/**
 * Creates a Stripe Billing Portal session for an authenticated User with an existing Stripe Customer.
 */
export async function createPortalSessionForUser(
  input: { userId: string; locale: AppLocale },
  deps: BillingDeps = {},
): Promise<{ url: string }> {
  const database = deps.db ?? db;
  const stripeClient = deps.stripe ?? stripe;

  return withSpan(
    "billing.portal_session",
    { userId: input.userId },
    async () => {
      const [existing] = await database
        .select()
        .from(subscription)
        .where(eq(subscription.userId, input.userId))
        .limit(1);

      if (!existing?.stripeCustomerId) {
        throw new BillingError(
          "NO_STRIPE_CUSTOMER",
          "No Stripe customer record exists for this user.",
        );
      }

      let portalSession: Stripe.BillingPortal.Session;
      try {
        portalSession = await stripeClient.billingPortal.sessions.create({
          customer: existing.stripeCustomerId,
          return_url: `${getAppUrl()}/${input.locale}/billing`,
        });
      } catch (error) {
        logger.error(
          {
            err: error,
            userId: input.userId,
            stripeCustomerId: existing.stripeCustomerId,
          },
          "Failed to create Stripe Billing Portal session",
        );
        throw new BillingError(
          "STRIPE_PORTAL_FAILED",
          "Failed to create Stripe Billing Portal session.",
        );
      }

      if (!portalSession.url) {
        throw new BillingError(
          "STRIPE_PORTAL_FAILED",
          "Stripe Billing Portal did not return a redirect URL.",
        );
      }

      return { url: portalSession.url };
    },
  );
}

interface WebhookSyncOutcome {
  userId?: string;
  subscriptionStatus?: string;
  planKey?: string;
  outcome: string;
}

async function upsertSubscriptionFromStripe(
  tx: DbExecutor,
  sub: Stripe.Subscription,
  fallbackUserId?: string,
): Promise<WebhookSyncOutcome> {
  const customerId =
    typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const priceId = sub.items?.data?.[0]?.price?.id ?? null;
  const resolvedPlan = resolvePlanFromPriceId(priceId);
  const isCanceled = sub.status === "canceled";
  const planKey = isCanceled ? "free" : resolvedPlan.planKey;
  const billingInterval = isCanceled ? null : resolvedPlan.billingInterval;
  const trialStarted = sub.status === "trialing" || sub.trial_end !== null;
  const sharedFields = {
    stripeSubscriptionId: sub.id,
    stripePriceId: priceId,
    planKey,
    billingInterval,
    status: sub.status,
    trialUsed: sql`${subscription.trialUsed} OR ${trialStarted}`,
    trialEndsAt: toTimestampDate(sub.trial_end),
    currentPeriodEnd: extractPeriodEnd(sub),
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
  };

  const [existingByCustomer] = await tx
    .select()
    .from(subscription)
    .where(eq(subscription.stripeCustomerId, customerId))
    .limit(1);

  if (existingByCustomer) {
    await tx
      .update(subscription)
      .set(sharedFields)
      .where(eq(subscription.id, existingByCustomer.id));
    return {
      userId: existingByCustomer.userId,
      subscriptionStatus: sub.status,
      planKey,
      outcome: "subscription_updated",
    };
  }

  const userId = sub.metadata?.userId || fallbackUserId;
  if (!userId) {
    return {
      subscriptionStatus: sub.status,
      planKey,
      outcome: "skipped_missing_user",
    };
  }

  await tx
    .insert(subscription)
    .values({
      id: randomUUID(),
      userId,
      stripeCustomerId: customerId,
      stripeSubscriptionId: sub.id,
      stripePriceId: priceId,
      planKey,
      billingInterval,
      status: sub.status,
      trialUsed: trialStarted,
      trialEndsAt: sharedFields.trialEndsAt,
      currentPeriodEnd: sharedFields.currentPeriodEnd,
      cancelAtPeriodEnd: sharedFields.cancelAtPeriodEnd,
    })
    .onConflictDoUpdate({
      target: subscription.userId,
      set: { stripeCustomerId: customerId, ...sharedFields },
    });

  return {
    userId,
    subscriptionStatus: sub.status,
    planKey,
    outcome: "subscription_upserted",
  };
}

async function handleCheckoutSessionCompleted(
  tx: DbExecutor,
  session: Stripe.Checkout.Session,
  stripeClient: Stripe,
): Promise<WebhookSyncOutcome> {
  const userId =
    session.client_reference_id || session.metadata?.userId || undefined;
  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;

  if (!subscriptionId) {
    return { userId, outcome: "skipped_missing_subscription" };
  }

  const stripeSub = await stripeClient.subscriptions.retrieve(subscriptionId);
  return upsertSubscriptionFromStripe(tx, stripeSub, userId);
}

async function handleInvoiceEvent(
  tx: DbExecutor,
  invoice: Stripe.Invoice,
  nextStatus: "active" | "past_due",
): Promise<WebhookSyncOutcome> {
  const subscriptionId = extractInvoiceSubscriptionId(invoice);
  if (!subscriptionId) {
    return { outcome: "skipped_missing_subscription" };
  }

  const [existing] = await tx
    .select()
    .from(subscription)
    .where(eq(subscription.stripeSubscriptionId, subscriptionId))
    .limit(1);

  if (!existing) {
    return { outcome: "skipped_subscription_not_found" };
  }

  // Do not overwrite "trialing" with "active" on $0 trial-start invoices
  if (
    nextStatus === "active" &&
    existing.status === "trialing" &&
    invoice.amount_paid === 0
  ) {
    return {
      userId: existing.userId,
      subscriptionStatus: existing.status,
      planKey: existing.planKey,
      outcome: "skipped_trial_zero_invoice",
    };
  }

  await tx
    .update(subscription)
    .set({ status: nextStatus })
    .where(eq(subscription.id, existing.id));

  return {
    userId: existing.userId,
    subscriptionStatus: nextStatus,
    planKey: existing.planKey,
    outcome: "invoice_status_updated",
  };
}

async function dispatchStripeWebhookEvent(
  tx: DbExecutor,
  event: Stripe.Event,
  stripeClient: Stripe,
): Promise<WebhookSyncOutcome> {
  switch (event.type) {
    case "checkout.session.completed":
      return handleCheckoutSessionCompleted(
        tx,
        event.data.object as Stripe.Checkout.Session,
        stripeClient,
      );
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return upsertSubscriptionFromStripe(
        tx,
        event.data.object as Stripe.Subscription,
      );
    case "invoice.paid":
      return handleInvoiceEvent(
        tx,
        event.data.object as Stripe.Invoice,
        "active",
      );
    case "invoice.payment_failed":
      return handleInvoiceEvent(
        tx,
        event.data.object as Stripe.Invoice,
        "past_due",
      );
    default:
      return { outcome: "ignored_event_type" };
  }
}

/**
 * Idempotently processes a verified Stripe webhook event inside a PostgreSQL transaction.
 */
export async function syncStripeWebhookEvent(
  event: Stripe.Event,
  deps: BillingDeps = {},
): Promise<{ processed: boolean; duplicate?: boolean }> {
  const database = deps.db ?? db;
  const stripeClient = deps.stripe ?? stripe;

  return withSpan(
    "billing.stripe_webhook",
    {
      stripeEventId: event.id,
      stripeEventType: event.type,
    },
    async (span) => {
      const result = await database.transaction(async (tx) => {
        const inserted = await tx
          .insert(stripeWebhookEvent)
          .values({ eventId: event.id, type: event.type })
          .onConflictDoNothing({ target: stripeWebhookEvent.eventId })
          .returning({ eventId: stripeWebhookEvent.eventId });

        if (inserted.length === 0) {
          const duplicateSync: WebhookSyncOutcome = { outcome: "duplicate" };
          return {
            duplicate: true as const,
            sync: duplicateSync,
          };
        }

        const sync = await dispatchStripeWebhookEvent(tx, event, stripeClient);
        return { duplicate: false as const, sync };
      });

      span.setAttribute("duplicate", result.duplicate);
      span.setAttribute("billing.outcome", result.sync.outcome);
      if (result.sync.userId) {
        span.setAttribute("user.id", result.sync.userId);
      }
      if (result.sync.subscriptionStatus) {
        span.setAttribute(
          "subscription.status",
          result.sync.subscriptionStatus,
        );
      }
      if (result.sync.planKey) {
        span.setAttribute("subscription.plan_key", result.sync.planKey);
      }

      logger.info(
        {
          stripeEventId: event.id,
          stripeEventType: event.type,
          duplicate: result.duplicate,
          userId: result.sync.userId,
          subscriptionStatus: result.sync.subscriptionStatus,
          planKey: result.sync.planKey,
          outcome: result.sync.outcome,
        },
        result.duplicate
          ? "Duplicate Stripe webhook event skipped"
          : "Stripe webhook event synchronized",
      );

      return result.duplicate
        ? { processed: false, duplicate: true }
        : { processed: true };
    },
  );
}

function isIgnorableStripeCancelError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as { code?: string; statusCode?: number; message?: string };
  if (err.code === "resource_missing" || err.statusCode === 404) {
    return true;
  }
  const message = err.message?.toLowerCase() ?? "";
  return (
    message.includes("already canceled") ||
    message.includes("already cancelled")
  );
}

/**
 * Cancels any active or trialing Stripe Subscription before Better Auth deletes a User.
 * Propagates Stripe errors so account deletion aborts cleanly without orphaning paid subscriptions.
 */
export async function cancelUserSubscriptionOnAccountDelete(
  userId: string,
  deps: BillingDeps = {},
): Promise<void> {
  const database = deps.db ?? db;
  const stripeClient = deps.stripe ?? stripe;

  const [existing] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, userId))
    .limit(1);

  if (!existing?.stripeSubscriptionId) {
    return;
  }

  const cancellableStatuses = new Set([
    "active",
    "trialing",
    "past_due",
    "incomplete",
    "unpaid",
    "paused",
  ]);
  if (!cancellableStatuses.has(existing.status)) {
    return;
  }

  try {
    await stripeClient.subscriptions.cancel(existing.stripeSubscriptionId);
  } catch (error) {
    if (isIgnorableStripeCancelError(error)) {
      return;
    }
    throw error;
  }
}

registerBeforeUserDeleteHook("stripe-billing", async (user) => {
  await cancelUserSubscriptionOnAccountDelete(user.id);
});
