import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockHeaders = vi.fn();
vi.mock("next/headers", () => ({
  headers: () => mockHeaders(),
}));

import {
  getCorrelationContext,
  runServerActionWithCorrelation,
  runWithCorrelationContext,
  updateCorrelationContext,
} from "./context.server";

describe("context.server", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });
  it("returns undefined outside of any correlation scope", () => {
    expect(getCorrelationContext()).toBeUndefined();
  });

  it("propagates correlation context across async boundaries", async () => {
    const result = await runWithCorrelationContext(
      {
        requestId: "req-123",
        userId: "usr-1",
        locale: "pt-BR",
        source: "api",
      },
      async () => {
        await Promise.resolve();
        return getCorrelationContext();
      },
    );

    expect(result).toEqual({
      requestId: "req-123",
      userId: "usr-1",
      locale: "pt-BR",
      source: "api",
    });
    expect(getCorrelationContext()).toBeUndefined();
  });

  it("merges nested correlation contexts without mutating the outer scope", async () => {
    await runWithCorrelationContext(
      { requestId: "req-outer", locale: "en" },
      async () => {
        const inner = await runWithCorrelationContext(
          { userId: "usr-inner", source: "inngest" },
          async () => getCorrelationContext(),
        );

        expect(inner).toEqual({
          requestId: "req-outer",
          locale: "en",
          userId: "usr-inner",
          source: "inngest",
        });
        expect(getCorrelationContext()).toEqual({
          requestId: "req-outer",
          locale: "en",
        });
      },
    );
  });

  it("updates the active correlation context in place and is a safe no-op outside a scope", () => {
    expect(() => updateCorrelationContext({ userId: "ignored" })).not.toThrow();

    runWithCorrelationContext({ requestId: "req-update" }, () => {
      updateCorrelationContext({ userId: "usr-42", locale: "en" });
      expect(getCorrelationContext()).toEqual({
        requestId: "req-update",
        userId: "usr-42",
        locale: "en",
      });
    });
  });

  describe("runServerActionWithCorrelation", () => {
    it("reuses active parent correlation requestId and source without calling headers()", async () => {
      const observed = await runWithCorrelationContext(
        { requestId: "req-parent", source: "rsc" },
        () =>
          runServerActionWithCorrelation("usr-1", "billing-action", async () =>
            getCorrelationContext(),
          ),
      );

      expect(observed).toEqual({
        requestId: "req-parent",
        userId: "usr-1",
        source: "rsc",
      });
      expect(mockHeaders).not.toHaveBeenCalled();
    });

    it("reads x-request-id from next/headers when no parent context exists", async () => {
      mockHeaders.mockResolvedValueOnce(
        new Headers({ "x-request-id": "req-from-header" }),
      );

      const observed = await runServerActionWithCorrelation(
        "usr-2",
        "profile-action",
        async () => getCorrelationContext(),
      );

      expect(observed).toEqual({
        requestId: "req-from-header",
        userId: "usr-2",
        source: "profile-action",
      });
    });

    it("falls back to a generated UUID when next/headers throws outside request scope", async () => {
      mockHeaders.mockRejectedValueOnce(
        new Error("headers was called outside a request scope"),
      );

      const observed = await runServerActionWithCorrelation(
        "usr-3",
        "server-action",
        async () => getCorrelationContext(),
      );

      expect(observed?.requestId).toBeTruthy();
      expect(observed).toMatchObject({
        userId: "usr-3",
        source: "server-action",
      });
    });
  });
});
