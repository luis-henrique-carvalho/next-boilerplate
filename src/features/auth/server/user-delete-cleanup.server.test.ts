import {
  SpanStatusCode,
  trace,
  type Span,
  type Tracer,
} from "@opentelemetry/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { logger } from "@/lib/observability/logger.server";
import {
  clearBeforeUserDeleteHooks,
  registerBeforeUserDeleteHook,
  runBeforeUserDeleteCleanup,
} from "./user-delete-cleanup.server";

function createFakeSpan() {
  return {
    setAttribute: vi.fn(),
    setAttributes: vi.fn(),
    addEvent: vi.fn(),
    setStatus: vi.fn(),
    updateName: vi.fn(),
    end: vi.fn(),
    isRecording: vi.fn(() => true),
    recordException: vi.fn(),
    spanContext: vi.fn(() => ({
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      spanId: "00f067aa0ba902b7",
      traceFlags: 1,
    })),
    addLink: vi.fn(),
    addLinks: vi.fn(),
  } as unknown as Span & {
    setAttribute: ReturnType<typeof vi.fn>;
    addEvent: ReturnType<typeof vi.fn>;
    recordException: ReturnType<typeof vi.fn>;
    setStatus: ReturnType<typeof vi.fn>;
    end: ReturnType<typeof vi.fn>;
  };
}

describe("user-delete-cleanup.server", () => {
  beforeEach(() => {
    clearBeforeUserDeleteHooks();
  });

  afterEach(() => {
    clearBeforeUserDeleteHooks();
    vi.restoreAllMocks();
  });

  it("wraps registered pre-delete hooks in auth.before_user_delete span and logs per-hook completion", async () => {
    const fakeSpan = createFakeSpan();
    const startActiveSpan = vi.fn(
      async (
        _name: string,
        _options: unknown,
        cb: (span: Span) => Promise<unknown>,
      ) => cb(fakeSpan),
    );
    vi.spyOn(trace, "getTracer").mockReturnValue({
      startActiveSpan,
    } as unknown as Tracer);
    const infoSpy = vi.spyOn(logger, "info");

    const order: string[] = [];
    registerBeforeUserDeleteHook("stripe-billing", async () => {
      order.push("stripe-billing");
    });
    registerBeforeUserDeleteHook("s3-storage", async () => {
      order.push("s3-storage");
    });

    await runBeforeUserDeleteCleanup({
      id: "usr_42",
      email: "ada@example.com",
      name: "Ada",
    });

    expect(order).toEqual(["stripe-billing", "s3-storage"]);
    expect(startActiveSpan).toHaveBeenCalledWith(
      "auth.before_user_delete",
      {
        attributes: expect.objectContaining({
          userId: "usr_42",
        }),
      },
      expect.any(Function),
    );
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "auth",
        userId: "usr_42",
        hook: "stripe-billing",
      }),
      expect.any(String),
    );
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "auth",
        userId: "usr_42",
        hook: "s3-storage",
      }),
      expect.any(String),
    );
    expect(fakeSpan.end).toHaveBeenCalledTimes(1);
  });

  it("logs structured error, records span exception, and aborts remaining hooks when a hook fails", async () => {
    const fakeSpan = createFakeSpan();
    const startActiveSpan = vi.fn(
      async (
        _name: string,
        _options: unknown,
        cb: (span: Span) => Promise<unknown>,
      ) => cb(fakeSpan),
    );
    vi.spyOn(trace, "getTracer").mockReturnValue({
      startActiveSpan,
    } as unknown as Tracer);
    const errorSpy = vi.spyOn(logger, "error");

    const rootCause = new Error("Stripe API unavailable");
    const s3Hook = vi.fn();
    registerBeforeUserDeleteHook("stripe-billing", async () => {
      throw rootCause;
    });
    registerBeforeUserDeleteHook("s3-storage", s3Hook);

    await expect(
      runBeforeUserDeleteCleanup({
        id: "usr_99",
        email: "grace@example.com",
        name: "Grace",
      }),
    ).rejects.toThrow(
      'Pre-delete cleanup "stripe-billing" failed for user usr_99: Stripe API unavailable',
    );

    expect(s3Hook).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: rootCause,
        source: "auth",
        userId: "usr_99",
        hook: "stripe-billing",
      }),
      expect.any(String),
    );
    expect(fakeSpan.recordException).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'Pre-delete cleanup "stripe-billing" failed for user usr_99: Stripe API unavailable',
      }),
    );
    expect(fakeSpan.setStatus).toHaveBeenCalledWith({
      code: SpanStatusCode.ERROR,
      message:
        'Pre-delete cleanup "stripe-billing" failed for user usr_99: Stripe API unavailable',
    });
    expect(fakeSpan.end).toHaveBeenCalledTimes(1);
  });
});
