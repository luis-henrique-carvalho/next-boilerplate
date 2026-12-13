import { SpanStatusCode, trace, type Span } from "@opentelemetry/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockRegisterOTel = vi.fn();
vi.mock("@vercel/otel", () => ({
  registerOTel: (...args: unknown[]) => mockRegisterOTel(...args),
}));

const mockSentryInit = vi.fn();
const mockSentryCaptureRequestError = vi.fn();
vi.mock("@sentry/nextjs", () => ({
  init: (...args: unknown[]) => mockSentryInit(...args),
  captureRequestError: (...args: unknown[]) =>
    mockSentryCaptureRequestError(...args),
}));

const mockReportServerError = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock("@/lib/observability/error-reporter.server", () => ({
  reportServerError: (...args: unknown[]) => mockReportServerError(...args),
}));

import { onRequestError, register } from "./instrumentation";

describe("instrumentation", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.OBSERVABILITY_PROVIDER;
    delete process.env.SENTRY_DSN;
    delete process.env.OTEL_SERVICE_NAME;
    process.env.NEXT_RUNTIME = "nodejs";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("is a complete no-op in none mode", async () => {
    await register();

    expect(mockRegisterOTel).not.toHaveBeenCalled();
    expect(mockSentryInit).not.toHaveBeenCalled();
  });

  it("registers @vercel/otel and never Sentry when OBSERVABILITY_PROVIDER=otel", async () => {
    process.env.OBSERVABILITY_PROVIDER = "otel";
    process.env.OTEL_SERVICE_NAME = "next-boilerplate-otel";

    await register();

    expect(mockRegisterOTel).toHaveBeenCalledWith({
      serviceName: "next-boilerplate-otel",
    });
    expect(mockSentryInit).not.toHaveBeenCalled();
  });

  it("registers @sentry/nextjs and never @vercel/otel when OBSERVABILITY_PROVIDER=sentry with DSN", async () => {
    process.env.OBSERVABILITY_PROVIDER = "sentry";
    process.env.SENTRY_DSN = "https://abc@sentry.io/1";

    await register();

    expect(mockSentryInit).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: "https://abc@sentry.io/1",
      }),
    );
    expect(mockRegisterOTel).not.toHaveBeenCalled();
  });

  it("skips @sentry/nextjs init when OBSERVABILITY_PROVIDER=sentry without DSN", async () => {
    process.env.OBSERVABILITY_PROVIDER = "sentry";

    await register();

    expect(mockSentryInit).not.toHaveBeenCalled();
    expect(mockRegisterOTel).not.toHaveBeenCalled();
  });

  it("forwards onRequestError events through reportServerError in Node.js runtime", async () => {
    const err = new Error("RSC failure");

    await onRequestError(
      err,
      {
        path: "/en/dashboard",
        method: "GET",
        headers: { "x-request-id": "req-inst-1" },
      },
      {
        routerKind: "App Router",
        routePath: "/[locale]/(app)/dashboard",
        routeType: "render",
        renderSource: "react-server-components",
        revalidateReason: undefined,
      },
    );

    expect(mockReportServerError).toHaveBeenCalledWith(err, {
      source: "next-instrumentation",
      path: "/en/dashboard",
      method: "GET",
      headers: { "x-request-id": "req-inst-1" },
      routerKind: "App Router",
      routePath: "/[locale]/(app)/dashboard",
      routeType: "render",
      requestId: "req-inst-1",
    });
  });

  it("avoids Node-only error-reporter import and sanitizes headers in edge sentry mode", async () => {
    process.env.NEXT_RUNTIME = "edge";
    process.env.OBSERVABILITY_PROVIDER = "sentry";
    const err = new Error("Proxy edge failure");

    await onRequestError(
      err,
      {
        path: "/en/dashboard",
        method: "GET",
        headers: {
          "x-request-id": "req-edge-1",
          authorization: "Bearer edge-secret",
          cookie: "session=secret",
          "stripe-signature": "t=1,v1=sig",
          "x-api-key": "sk_edge",
        },
      },
      {
        routerKind: "App Router",
        routePath: "/proxy",
        routeType: "proxy",
        renderSource: "server-rendering",
        revalidateReason: undefined,
      },
    );

    expect(mockReportServerError).not.toHaveBeenCalled();
    expect(mockSentryCaptureRequestError).toHaveBeenCalledWith(
      err,
      {
        path: "/en/dashboard",
        method: "GET",
        headers: {
          "x-request-id": "req-edge-1",
        },
      },
      expect.objectContaining({
        routePath: "/proxy",
        routeType: "proxy",
      }),
    );
  });

  it("records on active OTel span and emits structured JSON console.error in edge otel mode", async () => {
    process.env.NEXT_RUNTIME = "edge";
    process.env.OBSERVABILITY_PROVIDER = "otel";
    process.env.OTEL_SERVICE_NAME = "next-boilerplate-edge";

    const fakeSpan = {
      recordException: vi.fn(),
      setStatus: vi.fn(),
    } as unknown as Span;
    const spanSpy = vi.spyOn(trace, "getActiveSpan").mockReturnValue(fakeSpan);
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const err = new Error(
      "Edge proxy failed with Bearer edge-jwt-secret and postgresql://user:pass@db/app",
    );

    try {
      await onRequestError(
        err,
        {
          path: "/en/dashboard",
          method: "GET",
          headers: { "x-request-id": "req-edge-otel-1" },
        },
        {
          routerKind: "App Router",
          routePath: "/proxy",
          routeType: "proxy",
          renderSource: "server-rendering",
          revalidateReason: undefined,
        },
      );
    } finally {
      spanSpy.mockRestore();
    }

    expect(mockReportServerError).not.toHaveBeenCalled();
    expect(fakeSpan.recordException).toHaveBeenCalledWith(err);
    expect(fakeSpan.setStatus).toHaveBeenCalledWith({
      code: SpanStatusCode.ERROR,
      message: expect.not.stringContaining("edge-jwt-secret"),
    });
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
    const loggedJson = JSON.parse(
      String(consoleErrorSpy.mock.calls[0]?.[0]),
    ) as Record<string, unknown>;
    expect(loggedJson).toMatchObject({
      level: "error",
      service: "next-boilerplate-edge",
      runtime: "edge",
      source: "next-instrumentation",
      path: "/en/dashboard",
      method: "GET",
      routePath: "/proxy",
      routeType: "proxy",
      requestId: "req-edge-otel-1",
      errorName: "Error",
    });
    expect(String(loggedJson.errorMessage)).not.toContain("edge-jwt-secret");
    expect(String(loggedJson.errorMessage)).not.toContain("user:pass");
    consoleErrorSpy.mockRestore();
  });
});
