import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  checkoutInputSchema,
  isProActive,
  isTrialEligible,
} from "./billing.schemas";
import {
  getConfiguredTrialDays,
  resolvePlanFromPriceId,
  resolveStripePriceId,
} from "./billing.plans";

describe("billing.schemas", () => {
  it("validates checkoutInputSchema for month and year intervals", () => {
    expect(checkoutInputSchema.parse({ interval: "month" })).toEqual({
      interval: "month",
    });
    expect(checkoutInputSchema.parse({ interval: "year" })).toEqual({
      interval: "year",
    });
  });

  it("rejects invalid intervals and arbitrary priceId payloads", () => {
    expect(checkoutInputSchema.safeParse({ interval: "week" }).success).toBe(
      false,
    );
    expect(checkoutInputSchema.safeParse({}).success).toBe(false);
    // Strict schema should strip or reject unexpected fields; verify interval is required
    const parsed = checkoutInputSchema.safeParse({
      interval: "month",
      priceId: "price_tampered",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect("priceId" in parsed.data).toBe(false);
    }
  });

  it("evaluates isProActive only for pro plan with active or trialing status", () => {
    expect(isProActive(null)).toBe(false);
    expect(isProActive(undefined)).toBe(false);
    expect(isProActive({ planKey: "free", status: "active" })).toBe(false);
    expect(isProActive({ planKey: "pro", status: "canceled" })).toBe(false);
    expect(isProActive({ planKey: "pro", status: "past_due" })).toBe(false);
    expect(isProActive({ planKey: "pro", status: "incomplete" })).toBe(false);
    expect(isProActive({ planKey: "pro", status: "trialing" })).toBe(true);
    expect(isProActive({ planKey: "pro", status: "active" })).toBe(true);
  });

  it("evaluates isTrialEligible only when trialDays > 0 and trialUsed is false", () => {
    expect(isTrialEligible(null, 0)).toBe(false);
    expect(isTrialEligible(null, 14)).toBe(true);
    expect(isTrialEligible({ trialUsed: false }, 14)).toBe(true);
    expect(isTrialEligible({ trialUsed: true }, 14)).toBe(false);
    expect(isTrialEligible({ trialUsed: false }, 0)).toBe(false);
  });
});

describe("billing.plans", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.STRIPE_PRO_MONTHLY_PRICE_ID = "price_monthly_test";
    process.env.STRIPE_PRO_ANNUAL_PRICE_ID = "price_annual_test";
    process.env.STRIPE_TRIAL_DAYS = "14";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("parses STRIPE_TRIAL_DAYS safely with 0 as disabled", () => {
    expect(getConfiguredTrialDays()).toBe(14);

    process.env.STRIPE_TRIAL_DAYS = "0";
    expect(getConfiguredTrialDays()).toBe(0);

    process.env.STRIPE_TRIAL_DAYS = "-5";
    expect(getConfiguredTrialDays()).toBe(0);

    process.env.STRIPE_TRIAL_DAYS = "not-a-number";
    expect(getConfiguredTrialDays()).toBe(0);

    delete process.env.STRIPE_TRIAL_DAYS;
    expect(getConfiguredTrialDays()).toBe(0);
  });

  it("resolves server-side Stripe price IDs from env vars", () => {
    expect(resolveStripePriceId("month")).toBe("price_monthly_test");
    expect(resolveStripePriceId("year")).toBe("price_annual_test");

    delete process.env.STRIPE_PRO_MONTHLY_PRICE_ID;
    expect(resolveStripePriceId("month")).toBeNull();
  });

  it("maps Stripe price IDs back to planKey and billingInterval", () => {
    expect(resolvePlanFromPriceId("price_monthly_test")).toEqual({
      planKey: "pro",
      billingInterval: "month",
    });
    expect(resolvePlanFromPriceId("price_annual_test")).toEqual({
      planKey: "pro",
      billingInterval: "year",
    });
    expect(resolvePlanFromPriceId("price_unknown")).toEqual({
      planKey: "free",
      billingInterval: null,
    });
    expect(resolvePlanFromPriceId(null)).toEqual({
      planKey: "free",
      billingInterval: null,
    });
  });
});
