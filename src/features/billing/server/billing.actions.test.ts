import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as BillingServerModule from "./billing.server";

vi.mock("server-only", () => ({}));

const mockGetCurrentSession = vi.fn();
vi.mock("@/lib/auth/session.server", () => ({
  getCurrentSession: () => mockGetCurrentSession(),
}));

const mockGetLocale = vi.fn();
vi.mock("next-intl/server", () => ({
  getLocale: () => mockGetLocale(),
}));

const mockCreateCheckoutSessionForUser = vi.fn();
const mockCreatePortalSessionForUser = vi.fn();

vi.mock("@/features/billing/server/billing.server", async () => {
  const actual =
    await vi.importActual<typeof BillingServerModule>("./billing.server");
  return {
    ...actual,
    createCheckoutSessionForUser: (...args: unknown[]) =>
      mockCreateCheckoutSessionForUser(...args),
    createPortalSessionForUser: (...args: unknown[]) =>
      mockCreatePortalSessionForUser(...args),
  };
});

import {
  getCorrelationContext,
  type CorrelationContext,
} from "@/lib/observability/context.server";
import { logger } from "@/lib/observability/logger.server";
import {
  createCheckoutAction,
  openBillingPortalAction,
} from "./billing.actions";
import { BillingError } from "./billing.server";

describe("billing.actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetLocale.mockResolvedValue("en");
  });

  it("rejects unauthenticated createCheckoutAction calls", async () => {
    mockGetCurrentSession.mockResolvedValueOnce(null);

    await expect(createCheckoutAction({ interval: "month" })).resolves.toEqual({
      ok: false,
      errorCode: "UNAUTHORIZED",
    });
    expect(mockCreateCheckoutSessionForUser).not.toHaveBeenCalled();
  });

  it("rejects invalid interval payloads in createCheckoutAction", async () => {
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", email: "ada@example.com", name: "Ada" },
    });

    await expect(
      createCheckoutAction({ interval: "weekly" as "month" }),
    ).resolves.toEqual({
      ok: false,
      errorCode: "INVALID_INPUT",
    });
    expect(mockCreateCheckoutSessionForUser).not.toHaveBeenCalled();
  });

  it("delegates authenticated createCheckoutAction with localized locale and returns checkout URL", async () => {
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", email: "ada@example.com", name: "Ada" },
    });
    mockGetLocale.mockResolvedValueOnce("pt-BR");
    let observedContext: CorrelationContext | undefined;
    mockCreateCheckoutSessionForUser.mockImplementationOnce(async () => {
      observedContext = getCorrelationContext();
      return {
        url: "https://checkout.stripe.com/c/pay/cs_test_123",
        sessionId: "cs_test_123",
      };
    });

    await expect(createCheckoutAction({ interval: "year" })).resolves.toEqual({
      ok: true,
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });
    expect(observedContext?.requestId).toBeTruthy();
    expect(observedContext).toMatchObject({
      userId: "usr_1",
      source: "billing-action",
    });
    expect(mockCreateCheckoutSessionForUser).toHaveBeenCalledWith({
      userId: "usr_1",
      email: "ada@example.com",
      name: "Ada",
      locale: "pt-BR",
      interval: "year",
    });
  });

  it("maps BillingError codes cleanly in createCheckoutAction without error logging", async () => {
    const errorSpy = vi.spyOn(logger, "error");
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", email: "ada@example.com", name: "Ada" },
    });
    mockCreateCheckoutSessionForUser.mockRejectedValueOnce(
      new BillingError("PRICE_NOT_CONFIGURED", "Missing price"),
    );

    await expect(createCheckoutAction({ interval: "month" })).resolves.toEqual({
      ok: false,
      errorCode: "PRICE_NOT_CONFIGURED",
    });
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("logs unexpected non-BillingError failures in createCheckoutAction and returns GENERIC", async () => {
    const errorSpy = vi.spyOn(logger, "error");
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", email: "ada@example.com", name: "Ada" },
    });
    const unexpected = new Error("Unexpected DB outage");
    mockCreateCheckoutSessionForUser.mockRejectedValueOnce(unexpected);

    await expect(createCheckoutAction({ interval: "year" })).resolves.toEqual({
      ok: false,
      errorCode: "GENERIC",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: unexpected,
        userId: "usr_1",
        tags: expect.objectContaining({
          action: "createCheckoutAction",
          interval: "year",
        }),
      }),
      "Server error captured",
    );
    errorSpy.mockRestore();
  });

  it("maps ALREADY_SUBSCRIBED error code in createCheckoutAction", async () => {
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", email: "ada@example.com", name: "Ada" },
    });
    mockCreateCheckoutSessionForUser.mockRejectedValueOnce(
      new BillingError("ALREADY_SUBSCRIBED", "Already subscribed"),
    );

    await expect(createCheckoutAction({ interval: "month" })).resolves.toEqual({
      ok: false,
      errorCode: "ALREADY_SUBSCRIBED",
    });
  });

  it("rejects unauthenticated openBillingPortalAction calls", async () => {
    mockGetCurrentSession.mockResolvedValueOnce(null);

    await expect(openBillingPortalAction()).resolves.toEqual({
      ok: false,
      errorCode: "UNAUTHORIZED",
    });
    expect(mockCreatePortalSessionForUser).not.toHaveBeenCalled();
  });

  it("returns NO_STRIPE_CUSTOMER when user has no Stripe customer record", async () => {
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", email: "ada@example.com", name: "Ada" },
    });
    mockCreatePortalSessionForUser.mockRejectedValueOnce(
      new BillingError("NO_STRIPE_CUSTOMER", "No customer"),
    );

    await expect(openBillingPortalAction()).resolves.toEqual({
      ok: false,
      errorCode: "NO_STRIPE_CUSTOMER",
    });
  });

  it("returns Billing Portal URL for authenticated users with a Stripe customer", async () => {
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", email: "ada@example.com", name: "Ada" },
    });
    mockGetLocale.mockResolvedValueOnce("en");
    mockCreatePortalSessionForUser.mockResolvedValueOnce({
      url: "https://billing.stripe.com/p/session/bps_test_123",
    });

    await expect(openBillingPortalAction()).resolves.toEqual({
      ok: true,
      url: "https://billing.stripe.com/p/session/bps_test_123",
    });
    expect(mockCreatePortalSessionForUser).toHaveBeenCalledWith({
      userId: "usr_1",
      locale: "en",
    });
  });

  it("logs unexpected non-BillingError failures in openBillingPortalAction and returns GENERIC", async () => {
    const errorSpy = vi.spyOn(logger, "error");
    mockGetCurrentSession.mockResolvedValueOnce({
      user: { id: "usr_1", email: "ada@example.com", name: "Ada" },
    });
    const unexpected = new Error("Portal crash");
    mockCreatePortalSessionForUser.mockRejectedValueOnce(unexpected);

    await expect(openBillingPortalAction()).resolves.toEqual({
      ok: false,
      errorCode: "GENERIC",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: unexpected,
        userId: "usr_1",
        tags: expect.objectContaining({
          action: "openBillingPortalAction",
        }),
      }),
      "Server error captured",
    );
    errorSpy.mockRestore();
  });
});
