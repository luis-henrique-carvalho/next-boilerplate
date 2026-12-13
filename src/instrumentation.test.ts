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
    process.env.OTEL_SERVICE_NAME = "notebookai-otel";

    await register();

    expect(mockRegisterOTel).toHaveBeenCalledWith({
      serviceName: "notebookai-otel",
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

  it("avoids Node-only error-reporter import in edge runtime", async () => {
    process.env.NEXT_RUNTIME = "edge";
    process.env.OBSERVABILITY_PROVIDER = "sentry";
    const err = new Error("Proxy edge failure");

    await onRequestError(
      err,
      {
        path: "/en/dashboard",
        method: "GET",
        headers: {},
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
    expect(mockSentryCaptureRequestError).toHaveBeenCalledTimes(1);
  });
});
