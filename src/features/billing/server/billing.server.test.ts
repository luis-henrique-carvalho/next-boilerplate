import { trace, type Span, type Tracer } from "@opentelemetry/api";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import { stripeWebhookEvent, subscription, user } from "@/db/schema";
import { logger } from "@/lib/observability/logger.server";
import { createTestDb } from "@/test-utils/postgres-db";
import {
  BillingError,
  cancelUserSubscriptionOnAccountDelete,
  createCheckoutSessionForUser,
  createPortalSessionForUser,
  getEntitlementForUser,
  syncStripeWebhookEvent,
} from "./billing.server";

function createMockStripe() {
  return {
    customers: {
      create: vi.fn(async () => ({ id: `cus_${randomUUID()}` })),
    },
    checkout: {
      sessions: {
        create: vi.fn(async () => ({
          id: `cs_${randomUUID()}`,
          url: "https://checkout.stripe.com/c/pay/cs_test",
        })),
      },
    },
    billingPortal: {
      sessions: {
        create: vi.fn(async () => ({
          url: "https://billing.stripe.com/p/session/bps_test",
        })),
      },
    },
    subscriptions: {
      retrieve: vi.fn(),
      cancel: vi.fn(async () => ({ id: "sub_canceled", status: "canceled" })),
    },
  } as unknown as Stripe;
}

function makeStripeSubscription(
  overrides: Partial<Stripe.Subscription> & {
    customer: string;
    priceId?: string;
    periodEnd?: number;
  },
): Stripe.Subscription {
  const periodEnd =
    overrides.periodEnd ?? Math.floor(Date.now() / 1000) + 86400;
  const priceId = overrides.priceId ?? "price_monthly_test";

  return {
    id: overrides.id ?? "sub_test_123",
    object: "subscription",
    customer: overrides.customer,
    status: overrides.status ?? "active",
    cancel_at_period_end: overrides.cancel_at_period_end ?? false,
    trial_end: overrides.trial_end ?? null,
    metadata: overrides.metadata ?? {},
    items: {
      object: "list",
      data: [
        {
          id: "si_test_1",
          object: "subscription_item",
          current_period_end: periodEnd,
          price: {
            id: priceId,
          } as Stripe.Price,
        } as Stripe.SubscriptionItem,
      ],
      has_more: false,
      url: "/v1/subscription_items",
    },
  } as unknown as Stripe.Subscription;
}

describe("billing.server (postgres-test)", () => {
  const ctx = createTestDb();
  const createdUserIds: string[] = [];
  const createdEventIds: string[] = [];

  beforeAll(() => {
    vi.stubEnv("STRIPE_PRO_MONTHLY_PRICE_ID", "price_monthly_test");
    vi.stubEnv("STRIPE_PRO_ANNUAL_PRICE_ID", "price_annual_test");
    vi.stubEnv("STRIPE_TRIAL_DAYS", "14");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const eventId of createdEventIds.splice(0)) {
      await ctx.db
        .delete(stripeWebhookEvent)
        .where(eq(stripeWebhookEvent.eventId, eventId));
    }
    for (const userId of createdUserIds.splice(0)) {
      await ctx.db.delete(user).where(eq(user.id, userId));
    }
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await ctx.cleanup();
  });

  async function seedUser() {
    const id = `usr_${randomUUID()}`;
    createdUserIds.push(id);
    await ctx.db.insert(user).values({
      id,
      name: "Billing Test User",
      email: `${id}@example.com`,
      emailVerified: true,
    });
    return { id, email: `${id}@example.com`, name: "Billing Test User" };
  }

  it("returns free trial-eligible entitlement for users without a subscription row", async () => {
    const seeded = await seedUser();
    const entitlement = await getEntitlementForUser(seeded.id, { db: ctx.db });

    expect(entitlement).toEqual({
      planKey: "free",
      status: "free",
      billingInterval: null,
      isPro: false,
      isTrialing: false,
      trialEligible: true,
      trialDays: 14,
      trialEndsAt: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      hasStripeCustomer: false,
    });
  });

  it("creates Stripe customer, grants trial once, and denies trial on second checkout", async () => {
    const seeded = await seedUser();
    const mockStripe = createMockStripe();

    const first = await createCheckoutSessionForUser(
      {
        userId: seeded.id,
        email: seeded.email,
        name: seeded.name,
        locale: "pt-BR",
        interval: "month",
      },
      { db: ctx.db, stripe: mockStripe },
    );

    expect(first.url).toBe("https://checkout.stripe.com/c/pay/cs_test");
    expect(mockStripe.customers.create).toHaveBeenCalledTimes(1);
    expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "subscription",
        client_reference_id: seeded.id,
        success_url: "http://localhost:3000/pt-BR/billing?checkout=success",
        cancel_url: "http://localhost:3000/pt-BR/billing?checkout=canceled",
        subscription_data: {
          metadata: { userId: seeded.id },
          trial_period_days: 14,
        },
      }),
    );

    // Mark trialUsed = true as if user already had a trial
    await ctx.db
      .update(subscription)
      .set({ trialUsed: true })
      .where(eq(subscription.userId, seeded.id));

    await createCheckoutSessionForUser(
      {
        userId: seeded.id,
        email: seeded.email,
        name: seeded.name,
        locale: "en",
        interval: "year",
      },
      { db: ctx.db, stripe: mockStripe },
    );

    // Reused existing customer, did NOT create a second customer
    expect(mockStripe.customers.create).toHaveBeenCalledTimes(1);
    expect(mockStripe.checkout.sessions.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        subscription_data: {
          metadata: { userId: seeded.id },
        },
      }),
    );
  });

  it("throws NO_STRIPE_CUSTOMER on portal creation when user has no customer record", async () => {
    const seeded = await seedUser();
    const mockStripe = createMockStripe();

    await expect(
      createPortalSessionForUser(
        { userId: seeded.id, locale: "en" },
        { db: ctx.db, stripe: mockStripe },
      ),
    ).rejects.toThrowError(BillingError);
  });

  it("syncs webhook lifecycle transitions idempotently and latches trialUsed permanently", async () => {
    const seeded = await seedUser();
    const mockStripe = createMockStripe();
    const customerId = `cus_${randomUUID()}`;
    const subId = `sub_${randomUUID()}`;

    await ctx.db.insert(subscription).values({
      id: randomUUID(),
      userId: seeded.id,
      stripeCustomerId: customerId,
      planKey: "free",
      status: "incomplete",
      trialUsed: false,
      cancelAtPeriodEnd: false,
    });

    const trialEnd = Math.floor(Date.now() / 1000) + 14 * 86400;
    const evt1 = `evt_${randomUUID()}`;
    createdEventIds.push(evt1);

    const trialingEvent = {
      id: evt1,
      type: "customer.subscription.created",
      data: {
        object: makeStripeSubscription({
          id: subId,
          customer: customerId,
          status: "trialing",
          trial_end: trialEnd,
          priceId: "price_monthly_test",
        }),
      },
    } as unknown as Stripe.Event;

    const firstSync = await syncStripeWebhookEvent(trialingEvent, {
      db: ctx.db,
      stripe: mockStripe,
    });
    expect(firstSync).toEqual({ processed: true });

    // Idempotent replay of the exact same eventId emits span attributes + duplicate log
    const fakeSpan = {
      setAttribute: vi.fn(),
      setAttributes: vi.fn(),
      addEvent: vi.fn(),
      setStatus: vi.fn(),
      updateName: vi.fn(),
      end: vi.fn(),
      isRecording: vi.fn(() => true),
      recordException: vi.fn(),
    } as unknown as Span & {
      setAttribute: ReturnType<typeof vi.fn>;
      end: ReturnType<typeof vi.fn>;
    };
    const startActiveSpan = vi.fn(
      async (
        _name: string,
        _options: unknown,
        cb: (span: Span) => Promise<unknown>,
      ) => cb(fakeSpan),
    );
    const tracerSpy = vi
      .spyOn(trace, "getTracer")
      .mockReturnValue({ startActiveSpan } as unknown as Tracer);
    const infoSpy = vi.spyOn(logger, "info");

    const replaySync = await syncStripeWebhookEvent(trialingEvent, {
      db: ctx.db,
      stripe: mockStripe,
    });
    expect(replaySync).toEqual({ processed: false, duplicate: true });
    expect(startActiveSpan).toHaveBeenCalledWith(
      "billing.stripe_webhook",
      {
        attributes: {
          stripeEventId: evt1,
          stripeEventType: "customer.subscription.created",
        },
      },
      expect.any(Function),
    );
    expect(fakeSpan.setAttribute).toHaveBeenCalledWith("duplicate", true);
    expect(fakeSpan.setAttribute).toHaveBeenCalledWith(
      "billing.outcome",
      "duplicate",
    );
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeEventId: evt1,
        stripeEventType: "customer.subscription.created",
        duplicate: true,
      }),
      expect.any(String),
    );
    tracerSpy.mockRestore();
    infoSpy.mockRestore();

    let entitlement = await getEntitlementForUser(seeded.id, { db: ctx.db });
    expect(entitlement.isPro).toBe(true);
    expect(entitlement.isTrialing).toBe(true);
    expect(entitlement.trialEligible).toBe(false);
    expect(entitlement.billingInterval).toBe("month");

    // Transition to active via invoice.paid
    const evt2 = `evt_${randomUUID()}`;
    createdEventIds.push(evt2);
    await syncStripeWebhookEvent(
      {
        id: evt2,
        type: "customer.subscription.updated",
        data: {
          object: makeStripeSubscription({
            id: subId,
            customer: customerId,
            status: "active",
            trial_end: trialEnd,
            priceId: "price_annual_test",
          }),
        },
      } as unknown as Stripe.Event,
      { db: ctx.db, stripe: mockStripe },
    );

    entitlement = await getEntitlementForUser(seeded.id, { db: ctx.db });
    expect(entitlement.status).toBe("active");
    expect(entitlement.isPro).toBe(true);
    expect(entitlement.billingInterval).toBe("year");

    // Transition to past_due via invoice.payment_failed
    const evt3 = `evt_${randomUUID()}`;
    createdEventIds.push(evt3);
    await syncStripeWebhookEvent(
      {
        id: evt3,
        type: "invoice.payment_failed",
        data: {
          object: {
            id: "in_fail",
            parent: {
              subscription_details: {
                subscription: subId,
              },
            },
          },
        },
      } as unknown as Stripe.Event,
      { db: ctx.db, stripe: mockStripe },
    );

    entitlement = await getEntitlementForUser(seeded.id, { db: ctx.db });
    expect(entitlement.status).toBe("past_due");
    expect(entitlement.isPro).toBe(false);

    // Transition to canceled via customer.subscription.deleted
    const evt4 = `evt_${randomUUID()}`;
    createdEventIds.push(evt4);
    await syncStripeWebhookEvent(
      {
        id: evt4,
        type: "customer.subscription.deleted",
        data: {
          object: makeStripeSubscription({
            id: subId,
            customer: customerId,
            status: "canceled",
            trial_end: null,
          }),
        },
      } as unknown as Stripe.Event,
      { db: ctx.db, stripe: mockStripe },
    );

    entitlement = await getEntitlementForUser(seeded.id, { db: ctx.db });
    expect(entitlement.status).toBe("canceled");
    expect(entitlement.planKey).toBe("free");
    expect(entitlement.isPro).toBe(false);
    // trialUsed remains latched permanently
    expect(entitlement.trialEligible).toBe(false);
  });

  it("cancels active Stripe subscription on account delete and aborts if Stripe fails", async () => {
    const seeded = await seedUser();
    const mockStripe = createMockStripe();

    await ctx.db.insert(subscription).values({
      id: randomUUID(),
      userId: seeded.id,
      stripeCustomerId: `cus_${randomUUID()}`,
      stripeSubscriptionId: "sub_active_delete",
      planKey: "pro",
      billingInterval: "month",
      status: "active",
      trialUsed: true,
      cancelAtPeriodEnd: false,
    });

    await cancelUserSubscriptionOnAccountDelete(seeded.id, {
      db: ctx.db,
      stripe: mockStripe,
    });
    expect(mockStripe.subscriptions.cancel).toHaveBeenCalledWith(
      "sub_active_delete",
    );

    // If Stripe cancellation fails, error must propagate so user deletion aborts
    vi.mocked(mockStripe.subscriptions.cancel).mockRejectedValueOnce(
      new Error("Stripe API unavailable"),
    );
    await expect(
      cancelUserSubscriptionOnAccountDelete(seeded.id, {
        db: ctx.db,
        stripe: mockStripe,
      }),
    ).rejects.toThrow("Stripe API unavailable");

    // resource_missing is ignored cleanly
    vi.mocked(mockStripe.subscriptions.cancel).mockRejectedValueOnce(
      Object.assign(new Error("No such subscription"), {
        code: "resource_missing",
      }),
    );
    await expect(
      cancelUserSubscriptionOnAccountDelete(seeded.id, {
        db: ctx.db,
        stripe: mockStripe,
      }),
    ).resolves.toBeUndefined();
  });

  it("normalizes abandoned incomplete checkout without subscriptionId to free and hides portal eligibility", async () => {
    const seeded = await seedUser();
    await ctx.db.insert(subscription).values({
      id: randomUUID(),
      userId: seeded.id,
      stripeCustomerId: `cus_${randomUUID()}`,
      stripeSubscriptionId: null,
      planKey: "free",
      status: "incomplete",
      trialUsed: false,
      cancelAtPeriodEnd: false,
    });

    const entitlement = await getEntitlementForUser(seeded.id, { db: ctx.db });
    expect(entitlement.status).toBe("free");
    expect(entitlement.planKey).toBe("free");
    expect(entitlement.isPro).toBe(false);
    expect(entitlement.hasStripeCustomer).toBe(false);
  });

  it("throws ALREADY_SUBSCRIBED when user already has an active or trialing Pro subscription", async () => {
    const seeded = await seedUser();
    const mockStripe = createMockStripe();

    await ctx.db.insert(subscription).values({
      id: randomUUID(),
      userId: seeded.id,
      stripeCustomerId: `cus_${randomUUID()}`,
      stripeSubscriptionId: `sub_${randomUUID()}`,
      planKey: "pro",
      billingInterval: "month",
      status: "active",
      trialUsed: true,
      cancelAtPeriodEnd: false,
    });

    await expect(
      createCheckoutSessionForUser(
        {
          userId: seeded.id,
          email: seeded.email,
          name: seeded.name,
          locale: "en",
          interval: "year",
        },
        { db: ctx.db, stripe: mockStripe },
      ),
    ).rejects.toMatchObject({
      code: "ALREADY_SUBSCRIBED",
    });
    expect(mockStripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("wraps Stripe SDK errors in BillingError and emits structured logger.error without secrets", async () => {
    const seeded = await seedUser();
    const mockStripe = createMockStripe();
    const errorSpy = vi.spyOn(logger, "error");

    const checkoutBoom = new Error("Stripe network timeout");
    vi.mocked(mockStripe.checkout.sessions.create).mockRejectedValueOnce(
      checkoutBoom,
    );

    await expect(
      createCheckoutSessionForUser(
        {
          userId: seeded.id,
          email: seeded.email,
          name: seeded.name,
          locale: "en",
          interval: "month",
        },
        { db: ctx.db, stripe: mockStripe },
      ),
    ).rejects.toMatchObject({
      code: "STRIPE_CHECKOUT_FAILED",
    });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: checkoutBoom,
        userId: seeded.id,
        interval: "month",
        stripeCustomerId: expect.stringMatching(/^cus_/),
      }),
      "Failed to create Stripe Checkout session",
    );

    const portalBoom = new Error("Stripe portal error");
    vi.mocked(mockStripe.billingPortal.sessions.create).mockRejectedValueOnce(
      portalBoom,
    );

    await expect(
      createPortalSessionForUser(
        { userId: seeded.id, locale: "en" },
        { db: ctx.db, stripe: mockStripe },
      ),
    ).rejects.toMatchObject({
      code: "STRIPE_PORTAL_FAILED",
    });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: portalBoom,
        userId: seeded.id,
        stripeCustomerId: expect.stringMatching(/^cus_/),
      }),
      "Failed to create Stripe Billing Portal session",
    );

    const noCustomerSeeded = await seedUser();
    const customerBoom = new Error("Stripe customer create failed");
    vi.mocked(mockStripe.customers.create).mockRejectedValueOnce(customerBoom);

    await expect(
      createCheckoutSessionForUser(
        {
          userId: noCustomerSeeded.id,
          email: noCustomerSeeded.email,
          name: noCustomerSeeded.name,
          locale: "en",
          interval: "year",
        },
        { db: ctx.db, stripe: mockStripe },
      ),
    ).rejects.toMatchObject({
      code: "STRIPE_CHECKOUT_FAILED",
    });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: customerBoom,
        userId: noCustomerSeeded.id,
        interval: "year",
      }),
      "Failed to create Stripe customer",
    );
  });

  it("keeps trialing status on $0 invoice.paid and transitions to active on amount_paid > 0", async () => {
    const seeded = await seedUser();
    const mockStripe = createMockStripe();
    const subId = `sub_${randomUUID()}`;

    await ctx.db.insert(subscription).values({
      id: randomUUID(),
      userId: seeded.id,
      stripeCustomerId: `cus_${randomUUID()}`,
      stripeSubscriptionId: subId,
      planKey: "pro",
      billingInterval: "month",
      status: "trialing",
      trialUsed: true,
      cancelAtPeriodEnd: false,
    });

    const evtZero = `evt_${randomUUID()}`;
    createdEventIds.push(evtZero);
    await syncStripeWebhookEvent(
      {
        id: evtZero,
        type: "invoice.paid",
        data: {
          object: {
            id: "in_trial_zero",
            amount_paid: 0,
            parent: {
              subscription_details: {
                subscription: subId,
              },
            },
          },
        },
      } as unknown as Stripe.Event,
      { db: ctx.db, stripe: mockStripe },
    );

    let entitlement = await getEntitlementForUser(seeded.id, { db: ctx.db });
    expect(entitlement.status).toBe("trialing");

    const evtPaid = `evt_${randomUUID()}`;
    createdEventIds.push(evtPaid);
    await syncStripeWebhookEvent(
      {
        id: evtPaid,
        type: "invoice.paid",
        data: {
          object: {
            id: "in_paid_1900",
            amount_paid: 1900,
            parent: {
              subscription_details: {
                subscription: subId,
              },
            },
          },
        },
      } as unknown as Stripe.Event,
      { db: ctx.db, stripe: mockStripe },
    );

    entitlement = await getEntitlementForUser(seeded.id, { db: ctx.db });
    expect(entitlement.status).toBe("active");
    expect(entitlement.isPro).toBe(true);
  });
});
