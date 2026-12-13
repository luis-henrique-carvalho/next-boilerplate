import { SpanStatusCode, trace, type Span } from "@opentelemetry/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockLoggerError = vi.fn();
vi.mock("./logger.server", () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
  },
}));

const mockCaptureException = vi.fn();
const mockCaptureRequestError = vi.fn();
vi.mock("@sentry/nextjs", () => ({
  captureException: (...args: unknown[]) => mockCaptureException(...args),
  captureRequestError: (...args: unknown[]) => mockCaptureRequestError(...args),
}));

import { reportServerError } from "./error-reporter.server";

describe("error-reporter.server", () => {
  const originalProvider = process.env.OBSERVABILITY_PROVIDER;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.OBSERVABILITY_PROVIDER;
  });

  afterEach(() => {
    if (originalProvider === undefined) {
      delete process.env.OBSERVABILITY_PROVIDER;
    } else {
      process.env.OBSERVABILITY_PROVIDER = originalProvider;
    }
  });

  it("logs structured errors with digest and records exceptions on active OTel spans in none/otel mode", async () => {
    process.env.OBSERVABILITY_PROVIDER = "otel";
    const fakeSpan = {
      recordException: vi.fn(),
      setStatus: vi.fn(),
    } as unknown as Span;
    const spanSpy = vi.spyOn(trace, "getActiveSpan").mockReturnValue(fakeSpan);

    const err = Object.assign(new Error("RSC render crashed"), {
      digest: "DIGEST_123",
    });

    try {
      await reportServerError(err, {
        source: "rsc",
        route: "/en/dashboard",
        requestId: "req-1",
      });
    } finally {
      spanSpy.mockRestore();
    }

    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        err,
        digest: "DIGEST_123",
        source: "rsc",
        route: "/en/dashboard",
        requestId: "req-1",
      }),
      "Server error captured",
    );
    expect(fakeSpan.recordException).toHaveBeenCalledWith(err);
    expect(fakeSpan.setStatus).toHaveBeenCalledWith({
      code: SpanStatusCode.ERROR,
      message: "RSC render crashed",
    });
    expect(mockCaptureException).not.toHaveBeenCalled();
    expect(mockCaptureRequestError).not.toHaveBeenCalled();
  });

  it("forwards request errors to Sentry.captureRequestError in sentry mode with sanitized headers", async () => {
    process.env.OBSERVABILITY_PROVIDER = "sentry";
    const err = new Error("Action crashed");

    await reportServerError(err, {
      source: "next-instrumentation",
      path: "/en/billing",
      method: "POST",
      headers: {
        "x-request-id": "req-9",
        cookie: "secret=123",
        authorization: "Bearer secret",
      },
      routerKind: "App Router",
      routePath: "/[locale]/(app)/billing",
      routeType: "action",
    });

    expect(mockCaptureRequestError).toHaveBeenCalledWith(
      err,
      {
        path: "/en/billing",
        method: "POST",
        headers: {
          "x-request-id": "req-9",
        },
      },
      {
        routerKind: "App Router",
        routePath: "/[locale]/(app)/billing",
        routeType: "action",
      },
    );
    expect(mockCaptureException).not.toHaveBeenCalled();
  });

  it("forwards non-request errors to Sentry.captureException in sentry mode", async () => {
    process.env.OBSERVABILITY_PROVIDER = "sentry";
    const err = new Error("Worker failure");

    await reportServerError(err, {
      source: "inngest",
      route: "ai-infer",
      tags: { provider: "openai" },
      extra: { attempt: 2 },
    });

    expect(mockCaptureException).toHaveBeenCalledWith(err, {
      tags: { provider: "openai" },
      extra: expect.objectContaining({
        source: "inngest",
        route: "ai-infer",
        attempt: 2,
      }),
    });
  });

  it("deduplicates repeated reports for the same Error instance via WeakSet while reporting distinct instances", async () => {
    process.env.OBSERVABILITY_PROVIDER = "sentry";
    const err = new Error("Unhandled route crash");

    await reportServerError(err, {
      source: "api",
      route: "/api/billing",
      requestId: "req-dup-1",
    });
    await reportServerError(err, {
      source: "next-instrumentation",
      path: "/api/billing",
      method: "POST",
      routeType: "route",
      requestId: "req-dup-1",
    });

    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(mockCaptureException).toHaveBeenCalledTimes(1);
    expect(mockCaptureRequestError).not.toHaveBeenCalled();

    const distinctErr = new Error("Another crash");
    await reportServerError(distinctErr, { source: "api" });
    expect(mockLoggerError).toHaveBeenCalledTimes(2);
    expect(mockCaptureException).toHaveBeenCalledTimes(2);
  });
});
