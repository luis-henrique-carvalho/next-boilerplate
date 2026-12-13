import {
  SpanStatusCode,
  trace,
  type Span,
  type Tracer,
} from "@opentelemetry/api";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { withSpan } from "./tracer.server";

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
    recordException: ReturnType<typeof vi.fn>;
    setStatus: ReturnType<typeof vi.fn>;
    end: ReturnType<typeof vi.fn>;
  };
}

describe("tracer.server", () => {
  it("runs cleanly as a no-op when no OTel provider is registered", async () => {
    const result = await withSpan(
      "noop.task",
      { "test.key": "val" },
      async () => {
        return 42;
      },
    );
    expect(result).toBe(42);
  });

  it("starts an active span with defined attributes and ends it on success", async () => {
    const fakeSpan = createFakeSpan();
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

    try {
      const output = await withSpan(
        "billing.checkout",
        { "user.id": "usr_1", "stripe.price": undefined, "trial.days": 14 },
        async () => "ok",
      );

      expect(output).toBe("ok");
      expect(tracerSpy).toHaveBeenCalledWith("next-boilerplate");
      expect(startActiveSpan).toHaveBeenCalledWith(
        "billing.checkout",
        { attributes: { "user.id": "usr_1", "trial.days": 14 } },
        expect.any(Function),
      );
      expect(fakeSpan.end).toHaveBeenCalledTimes(1);
      expect(fakeSpan.recordException).not.toHaveBeenCalled();
    } finally {
      tracerSpy.mockRestore();
    }
  });

  it("records exception, sets ERROR status, ends span, and rethrows errors", async () => {
    const fakeSpan = createFakeSpan();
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

    const boom = new Error("DB connection failed");
    try {
      await expect(
        withSpan("db.query", {}, async () => {
          throw boom;
        }),
      ).rejects.toThrow("DB connection failed");

      expect(fakeSpan.recordException).toHaveBeenCalledWith(boom);
      expect(fakeSpan.setStatus).toHaveBeenCalledWith({
        code: SpanStatusCode.ERROR,
        message: "DB connection failed",
      });
      expect(fakeSpan.end).toHaveBeenCalledTimes(1);
    } finally {
      tracerSpy.mockRestore();
    }
  });

  it("normalizes non-Error thrown values when recording span failures", async () => {
    const fakeSpan = createFakeSpan();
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

    try {
      await expect(
        withSpan("storage.read", undefined, () => {
          throw "raw-string-error";
        }),
      ).rejects.toBe("raw-string-error");

      expect(fakeSpan.recordException).toHaveBeenCalledWith(
        expect.objectContaining({ message: "raw-string-error" }),
      );
      expect(fakeSpan.setStatus).toHaveBeenCalledWith({
        code: SpanStatusCode.ERROR,
        message: "raw-string-error",
      });
      expect(fakeSpan.end).toHaveBeenCalledTimes(1);
    } finally {
      tracerSpy.mockRestore();
    }
  });
});
