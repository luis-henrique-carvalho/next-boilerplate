import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockConstructEvent = vi.fn();
vi.mock("@/lib/stripe", () => ({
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

import { POST } from "./route";

describe("POST /api/webhooks/stripe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
  });

  it("returns 400 when stripe-signature verification fails", async () => {
    mockConstructEvent.mockImplementationOnce(() => {
      throw new Error("Invalid signature");
    });

    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "bad_sig" },
      body: "{}",
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockSyncStripeWebhookEvent).not.toHaveBeenCalled();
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

  it("verifies signature and delegates valid event to syncStripeWebhookEvent", async () => {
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
    await expect(res.json()).resolves.toEqual({
      received: true,
      duplicate: false,
    });
    expect(mockSyncStripeWebhookEvent).toHaveBeenCalledWith(fakeEvent);
  });

  it("returns duplicate: true when event was already processed", async () => {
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
  });
});
