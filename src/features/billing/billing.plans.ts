import type { BillingInterval, PlanKey } from "./billing.schemas";

/**
 * Parses `STRIPE_TRIAL_DAYS` from the server environment.
 * Returns `0` when unset, invalid, or non-positive (trial disabled).
 */
export function getConfiguredTrialDays(): number {
  const raw = process.env.STRIPE_TRIAL_DAYS?.trim();
  if (!raw) {
    return 0;
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }

  return Math.floor(parsed);
}

/**
 * Resolves the server-configured Stripe Price ID for a validated billing interval.
 * Returns `null` when the corresponding environment variable is not configured.
 */
export function resolveStripePriceId(interval: BillingInterval): string | null {
  const value =
    interval === "month"
      ? process.env.STRIPE_PRO_MONTHLY_PRICE_ID?.trim()
      : process.env.STRIPE_PRO_ANNUAL_PRICE_ID?.trim();

  return value && value.length > 0 ? value : null;
}

/**
 * Maps a Stripe Price ID back to our canonical `PlanKey` and `BillingInterval`.
 */
export function resolvePlanFromPriceId(priceId: string | null | undefined): {
  planKey: PlanKey;
  billingInterval: BillingInterval | null;
} {
  if (!priceId) {
    return { planKey: "free", billingInterval: null };
  }

  const monthlyId = resolveStripePriceId("month");
  if (monthlyId && priceId === monthlyId) {
    return { planKey: "pro", billingInterval: "month" };
  }

  const annualId = resolveStripePriceId("year");
  if (annualId && priceId === annualId) {
    return { planKey: "pro", billingInterval: "year" };
  }

  return { planKey: "free", billingInterval: null };
}
