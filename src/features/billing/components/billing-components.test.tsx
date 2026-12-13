import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import enBilling from "../../../../messages/en/billing.json";
import type { EntitlementDTO } from "../billing.schemas";

const mockCreateCheckoutAction = vi.fn();
const mockOpenBillingPortalAction = vi.fn();

vi.mock("@/features/billing/server/billing.actions", () => ({
  createCheckoutAction: (...args: unknown[]) =>
    mockCreateCheckoutAction(...args),
  openBillingPortalAction: (...args: unknown[]) =>
    mockOpenBillingPortalAction(...args),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { BillingPlanCards } from "./billing-plan-cards";
import { PricingSection } from "./pricing-section";

function renderWithIntl(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ Billing: enBilling }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

const freeEntitlement: EntitlementDTO = {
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
};

const proEntitlement: EntitlementDTO = {
  planKey: "pro",
  status: "active",
  billingInterval: "month",
  isPro: true,
  isTrialing: false,
  trialEligible: false,
  trialDays: 14,
  trialEndsAt: null,
  currentPeriodEnd: "2027-01-15T00:00:00.000Z",
  cancelAtPeriodEnd: false,
  hasStripeCustomer: true,
};

describe("PricingSection", () => {
  it("toggles between monthly and annual prices and shows trial badge when trialDays > 0", () => {
    renderWithIntl(<PricingSection trialDays={14} isAuthenticated={false} />);

    expect(screen.getByText("$19")).toBeDefined();
    expect(screen.getByText("14-day free trial")).toBeDefined();

    const annualTab = screen.getByRole("tab", { name: /Annual/i });
    fireEvent.click(annualTab);

    expect(screen.getByText("$190")).toBeDefined();
    expect(
      screen
        .getByText(/Start with Pro/i)
        .closest("a")
        ?.getAttribute("href"),
    ).toBe("/sign-up");
  });

  it("hides trial badge when trialDays is 0 and links authenticated users to /billing", () => {
    renderWithIntl(<PricingSection trialDays={0} isAuthenticated={true} />);

    expect(screen.queryByText(/free trial/i)).toBeNull();
    expect(
      screen
        .getByText(/Manage in Billing/i)
        .closest("a")
        ?.getAttribute("href"),
    ).toBe("/billing");
  });
});

describe("BillingPlanCards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders checkout success banner and triggers createCheckoutAction on upgrade", async () => {
    mockCreateCheckoutAction.mockResolvedValueOnce({
      ok: true,
      url: "https://checkout.stripe.com/c/pay/test",
    });

    const assignSpy = vi.fn();
    Object.defineProperty(window, "location", {
      writable: true,
      value: { assign: assignSpy },
    });

    renderWithIntl(
      <BillingPlanCards
        entitlement={freeEntitlement}
        locale="en"
        checkoutStatus="success"
      />,
    );

    expect(screen.getByText("Subscription updated")).toBeDefined();

    const upgradeButton = screen.getByRole("button", {
      name: /Start 14-day free trial/i,
    });
    fireEvent.click(upgradeButton);

    await waitFor(() => {
      expect(mockCreateCheckoutAction).toHaveBeenCalledWith({
        interval: "month",
      });
    });
    expect(assignSpy).toHaveBeenCalledWith(
      "https://checkout.stripe.com/c/pay/test",
    );
  });

  it("triggers openBillingPortalAction for subscribed users", async () => {
    mockOpenBillingPortalAction.mockResolvedValueOnce({
      ok: true,
      url: "https://billing.stripe.com/p/session/test",
    });

    const assignSpy = vi.fn();
    Object.defineProperty(window, "location", {
      writable: true,
      value: { assign: assignSpy },
    });

    renderWithIntl(
      <BillingPlanCards
        entitlement={proEntitlement}
        locale="en"
        checkoutStatus={null}
      />,
    );

    expect(screen.getByText("Active")).toBeDefined();

    const portalButton = screen.getByRole("button", {
      name: /Manage subscription/i,
    });
    fireEvent.click(portalButton);

    await waitFor(() => {
      expect(mockOpenBillingPortalAction).toHaveBeenCalledTimes(1);
    });
    expect(assignSpy).toHaveBeenCalledWith(
      "https://billing.stripe.com/p/session/test",
    );
    expect((portalButton as HTMLButtonElement).disabled).toBe(true);
  });

  it("hides Manage subscription button when hasStripeCustomer is false and handles unexpected rejections", async () => {
    mockCreateCheckoutAction.mockRejectedValueOnce(new Error("Network error"));

    renderWithIntl(
      <BillingPlanCards
        entitlement={freeEntitlement}
        locale="en"
        checkoutStatus={null}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /Manage subscription/i }),
    ).toBeNull();

    const upgradeButton = screen.getByRole("button", {
      name: /Start 14-day free trial/i,
    });
    fireEvent.click(upgradeButton);

    await waitFor(() => {
      expect(mockCreateCheckoutAction).toHaveBeenCalledTimes(1);
      expect((upgradeButton as HTMLButtonElement).disabled).toBe(false);
    });
  });
});
