import { z } from "zod";

export const BILLING_INTERVALS = ["month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export const PLAN_KEYS = ["free", "pro"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export const SUBSCRIPTION_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "unpaid",
  "paused",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/**
 * Validated client input for initiating Stripe Checkout.
 * Never accepts raw Stripe price IDs from the client.
 */
export const checkoutInputSchema = z.object({
  interval: z.enum(BILLING_INTERVALS),
});

export type CheckoutInput = z.infer<typeof checkoutInputSchema>;

/**
 * Minimal, safe Subscription entitlement DTO exposed to Server Components and Client Components.
 */
export interface EntitlementDTO {
  planKey: PlanKey;
  status: SubscriptionStatus | "free";
  billingInterval: BillingInterval | null;
  isPro: boolean;
  isTrialing: boolean;
  trialEligible: boolean;
  trialDays: number;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasStripeCustomer: boolean;
}

/**
 * Returns true when a persisted Subscription grants active Pro access.
 */
export function isProActive(
  record: { planKey: string; status: string } | null | undefined,
): boolean {
  if (!record || record.planKey !== "pro") {
    return false;
  }

  return record.status === "active" || record.status === "trialing";
}

/**
 * Returns true when the User has never used a Free Trial and trial days > 0 are configured.
 */
export function isTrialEligible(
  record: { trialUsed: boolean } | null | undefined,
  trialDays: number,
): boolean {
  if (trialDays <= 0) {
    return false;
  }

  return !(record?.trialUsed ?? false);
}

/**
 * Default Free-tier entitlement DTO for users without an active Subscription.
 */
export function createDefaultFreeEntitlement(
  trialDays: number,
  hasStripeCustomer = false,
  trialUsed = false,
): EntitlementDTO {
  return {
    planKey: "free",
    status: "free",
    billingInterval: null,
    isPro: false,
    isTrialing: false,
    trialEligible: isTrialEligible({ trialUsed }, trialDays),
    trialDays,
    trialEndsAt: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    hasStripeCustomer,
  };
}
