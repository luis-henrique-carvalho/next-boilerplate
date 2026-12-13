import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as BillingServerModule from "./billing.server";

vi.mock("server-only", () => ({}));

const mockGetCurrentSession = vi.fn();
vi.mock("@/lib/session.server", () => ({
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
    mockCreateCheckoutSessionForUser.mockResolvedValueOnce({
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
      sessionId: "cs_test_123",
    });

    await expect(createCheckoutAction({ interval: "year" })).resolves.toEqual({
      ok: true,
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });
    expect(mockCreateCheckoutSessionForUser).toHaveBeenCalledWith({
      userId: "usr_1",
      email: "ada@example.com",
      name: "Ada",
      locale: "pt-BR",
      interval: "year",
    });
  });

  it("maps BillingError codes cleanly in createCheckoutAction", async () => {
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
});
