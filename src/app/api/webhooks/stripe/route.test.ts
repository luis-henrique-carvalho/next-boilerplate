import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockConstructEvent = vi.fn();
vi.mock("@/lib/billing/stripe", () => ({
  stripe: {
    webhooks: {
      constructEvent: (...args: unknown[]) => mockConstructEvent(...args),
    },
  },
}));

const mockSyncStripeWebhookEvent = vi.fn();
vi.mock("@/features/billing/server/billing.server", () => ({
  syncStripeWebhookEvent: (...args: unknown[]) =>
    mockSyncStripeWebhookEvent(...args),
}));

import { logger } from "@/lib/observability/logger.server";
import { POST } from "./route";

describe("POST /api/webhooks/stripe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
  });

  it("returns 400 and logs warning without signature or payload when verification fails", async () => {
    const warnSpy = vi.spyOn(logger, "warn");
    mockConstructEvent.mockImplementationOnce(() => {
      throw new Error("Invalid signature");
    });

    const rawBody = JSON.stringify({ sensitive: "raw-webhook-payload" });
    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: {
        "stripe-signature": "bad_sig_secret_value",
        "x-request-id": "req-stripe-bad-sig",
      },
      body: rawBody,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(res.headers.get("x-request-id")).toBe("req-stripe-bad-sig");
    expect(mockSyncStripeWebhookEvent).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const serializedLog = JSON.stringify(warnSpy.mock.calls[0]);
    expect(serializedLog).not.toContain("bad_sig_secret_value");
    expect(serializedLog).not.toContain("raw-webhook-payload");
    warnSpy.mockRestore();
  });

  it("returns 400 when STRIPE_WEBHOOK_SECRET is not configured", async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;

    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=sig" },
      body: "{}",
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockConstructEvent).not.toHaveBeenCalled();
    expect(mockSyncStripeWebhookEvent).not.toHaveBeenCalled();
  });

  it("verifies signature, delegates valid event, propagates x-request-id, and logs outcome", async () => {
    const infoSpy = vi.spyOn(logger, "info");
    const fakeEvent = {
      id: "evt_123",
      type: "customer.subscription.created",
      data: { object: {} },
    };
    mockConstructEvent.mockReturnValueOnce(fakeEvent);
    mockSyncStripeWebhookEvent.mockResolvedValueOnce({ processed: true });

    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=valid" },
      body: JSON.stringify(fakeEvent),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();
    await expect(res.json()).resolves.toEqual({
      received: true,
      duplicate: false,
    });
    expect(mockSyncStripeWebhookEvent).toHaveBeenCalledWith(fakeEvent);
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeEventId: "evt_123",
        stripeEventType: "customer.subscription.created",
        duplicate: false,
      }),
      expect.any(String),
    );
    infoSpy.mockRestore();
  });

  it("returns duplicate: true when event was already processed", async () => {
    const infoSpy = vi.spyOn(logger, "info");
    const fakeEvent = {
      id: "evt_dup",
      type: "invoice.paid",
      data: { object: {} },
    };
    mockConstructEvent.mockReturnValueOnce(fakeEvent);
    mockSyncStripeWebhookEvent.mockResolvedValueOnce({
      processed: false,
      duplicate: true,
    });

    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=valid" },
      body: JSON.stringify(fakeEvent),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      received: true,
      duplicate: true,
    });
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeEventId: "evt_dup",
        stripeEventType: "invoice.paid",
        duplicate: true,
      }),
      expect.any(String),
    );
    infoSpy.mockRestore();
  });

  it("reports unhandled webhook processing errors via withObservability", async () => {
    const errorSpy = vi.spyOn(logger, "error");
    const fakeEvent = {
      id: "evt_err",
      type: "checkout.session.completed",
      data: { object: {} },
    };
    mockConstructEvent.mockReturnValueOnce(fakeEvent);
    mockSyncStripeWebhookEvent.mockRejectedValueOnce(new Error("DB timeout"));

    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: {
        "stripe-signature": "t=1,v1=valid",
        "x-request-id": "req-stripe-err",
      },
      body: JSON.stringify(fakeEvent),
    });

    await expect(POST(req)).rejects.toThrow("DB timeout");
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "stripe-webhook",
        route: "/api/webhooks/stripe",
        requestId: "req-stripe-err",
      }),
      "Server error captured",
    );
    errorSpy.mockRestore();
  });
});
