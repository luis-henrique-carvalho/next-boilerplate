import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  getCorrelationContext,
  runWithCorrelationContext,
  updateCorrelationContext,
} from "./context.server";

describe("context.server", () => {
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
});
