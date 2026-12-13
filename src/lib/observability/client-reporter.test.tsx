import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockSentryModuleLoad,
  mockSentryInit,
  mockSentryCaptureException,
  mockSentryAddBreadcrumb,
  mockSentryCaptureRouterTransitionStart,
} = vi.hoisted(() => ({
  mockSentryModuleLoad: vi.fn(),
  mockSentryInit: vi.fn(),
  mockSentryCaptureException: vi.fn(),
  mockSentryAddBreadcrumb: vi.fn(),
  mockSentryCaptureRouterTransitionStart: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => {
  mockSentryModuleLoad();
  return {
    init: (...args: unknown[]) => mockSentryInit(...args),
    captureException: (...args: unknown[]) =>
      mockSentryCaptureException(...args),
    addBreadcrumb: (...args: unknown[]) => mockSentryAddBreadcrumb(...args),
    captureRouterTransitionStart: (...args: unknown[]) =>
      mockSentryCaptureRouterTransitionStart(...args),
  };
});

import {
  CLIENT_ERROR_LIMITS,
  clientErrorReportSchema,
} from "./client-error.schemas";
import {
  getNavigationBreadcrumbs,
  initClientObservability,
  recordNavigationBreadcrumb,
  reportClientError,
  resetClientReporterState,
} from "./client-reporter";

describe("client-reporter & instrumentation-client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetClientReporterState();
    vi.unstubAllEnvs();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    resetClientReporterState();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("contains zero server-only, *.server*, or static @sentry/nextjs imports in client-reporter and instrumentation-client", () => {
    const reporterSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/observability/client-reporter.ts"),
      "utf8",
    );
    const instrumentationSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/instrumentation-client.ts"),
      "utf8",
    );

    for (const source of [reporterSrc, instrumentationSrc]) {
      expect(source).not.toMatch(/server-only/);
      expect(source).not.toMatch(/\.server['"]/);
      expect(source).not.toMatch(
        /^import\s+(?!type\b)[^;]*["']@sentry\/nextjs["']/m,
      );
    }
    expect(reporterSrc).toMatch(/import\(["']@sentry\/nextjs["']\)/);
  });

  it("does not dynamically import @sentry/nextjs in none or otel modes", async () => {
    vi.resetModules();
    mockSentryModuleLoad.mockClear();

    const reporter = await import("./client-reporter");
    const instrumentation = await import("@/instrumentation-client");

    try {
      vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_PROVIDER", "none");
      reporter.initClientObservability();
      instrumentation.onRouterTransitionStart("/en/home", "push");
      reporter.reportClientError(new Error("none failure"), {
        scope: "runtime",
      });

      vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_PROVIDER", "otel");
      vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@sentry.io/999");
      const sendBeaconSpy = vi.fn(() => true);
      Object.defineProperty(navigator, "sendBeacon", {
        configurable: true,
        value: sendBeaconSpy,
      });

      reporter.initClientObservability();
      instrumentation.onRouterTransitionStart("/en/otel", "push");
      reporter.reportClientError(new Error("otel failure"), {
        scope: "runtime",
      });

      await Promise.resolve();
      await Promise.resolve();

      expect(mockSentryModuleLoad).not.toHaveBeenCalled();
      expect(mockSentryInit).not.toHaveBeenCalled();
      expect(mockSentryAddBreadcrumb).not.toHaveBeenCalled();
      expect(mockSentryCaptureRouterTransitionStart).not.toHaveBeenCalled();
      expect(mockSentryCaptureException).not.toHaveBeenCalled();
    } finally {
      reporter.resetClientReporterState();
    }
  });

  it("falls back to console.error without network calls or Sentry init in none mode", () => {
    vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_PROVIDER", "none");
    const fetchSpy = vi.fn();
    const sendBeaconSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: sendBeaconSpy,
    });

    initClientObservability();
    reportClientError(new Error("Local failure"), {
      scope: "runtime",
      digest: "digest_local",
      route: "/en/dashboard?token=secret",
    });

    expect(mockSentryInit).not.toHaveBeenCalled();
    expect(sendBeaconSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      "[observability:client-error]",
      expect.objectContaining({
        name: "Error",
        message: "Local failure",
        scope: "runtime",
        digest: "digest_local",
        route: "/en/dashboard",
      }),
    );
  });

  it("sanitizes, truncates, and sends bounded ClientErrorReport via sendBeacon in otel mode", async () => {
    vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_PROVIDER", "otel");
    const sendBeaconSpy = vi.fn(
      (_url: string | URL, _data?: BodyInit | null) => true,
    );
    const fetchSpy = vi.fn();
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: sendBeaconSpy,
    });
    vi.stubGlobal("fetch", fetchSpy);

    const oversizedError = new Error(
      `Bearer secret_jwt_token ${"x".repeat(700)}`,
    );
    oversizedError.name = `CustomError${"N".repeat(200)}`;
    oversizedError.stack = `Error: stack\n${"frame\n".repeat(500)}`;

    reportClientError(oversizedError, {
      scope: "app",
      digest: "d".repeat(200),
      route: `https://app.test/en/reset-password?token=top_secret#${"h".repeat(400)}`,
    });

    expect(sendBeaconSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();

    const firstCall = sendBeaconSpy.mock.calls[0];
    expect(firstCall).toBeDefined();
    const endpoint = firstCall?.[0];
    const blob = firstCall?.[1] as Blob;
    expect(endpoint).toBe("/api/observability/client-error");
    const payload = JSON.parse(await blob.text()) as Record<string, unknown>;
    const parsed = clientErrorReportSchema.safeParse(payload);

    expect(parsed.success).toBe(true);
    expect(payload.name).toHaveLength(CLIENT_ERROR_LIMITS.maxNameLength);
    expect(payload.message).toHaveLength(CLIENT_ERROR_LIMITS.maxMessageLength);
    expect(String(payload.message)).not.toContain("secret_jwt_token");
    expect(String(payload.stack)).toHaveLength(
      CLIENT_ERROR_LIMITS.maxStackLength,
    );
    expect(String(payload.digest)).toHaveLength(
      CLIENT_ERROR_LIMITS.maxDigestLength,
    );
    expect(payload.route).toBe("/en/reset-password");
  });

  it("falls back to fetch(..., { keepalive: true }) when sendBeacon returns false or is unavailable", () => {
    vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_PROVIDER", "otel");
    const sendBeaconSpy = vi.fn(() => false);
    const fetchSpy = vi.fn(async () => new Response(null, { status: 202 }));
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: sendBeaconSpy,
    });
    vi.stubGlobal("fetch", fetchSpy);

    reportClientError(new Error("Network fallback test"), { scope: "global" });

    expect(sendBeaconSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/observability/client-error",
      expect.objectContaining({
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json" },
      }),
    );
  });

  it("tracks bounded navigation breadcrumbs (max 10) and strips sensitive query params", () => {
    for (let i = 0; i < 14; i += 1) {
      recordNavigationBreadcrumb(
        `https://app.test/en/page-${i}?token=secret_${i}`,
        "push",
      );
    }

    const breadcrumbs = getNavigationBreadcrumbs();
    expect(breadcrumbs).toHaveLength(CLIENT_ERROR_LIMITS.maxBreadcrumbs);
    expect(breadcrumbs[0]?.route).toBe("/en/page-4");
    expect(breadcrumbs[9]?.route).toBe("/en/page-13");
    expect(JSON.stringify(breadcrumbs)).not.toContain("secret_");
  });

  it("deduplicates identical errors inside the dedup window and allows reporting again afterward", () => {
    vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_PROVIDER", "otel");
    const sendBeaconSpy = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: sendBeaconSpy,
    });

    const err = new Error("Repeated crash");
    reportClientError(err, { scope: "runtime", now: 1_000 });
    reportClientError(err, { scope: "runtime", now: 2_500 });
    expect(sendBeaconSpy).toHaveBeenCalledTimes(1);

    reportClientError(err, { scope: "runtime", now: 7_000 });
    expect(sendBeaconSpy).toHaveBeenCalledTimes(2);
  });

  it("lazy-loads Sentry without blocking init and forwards errors and router transitions in sentry mode", async () => {
    vi.resetModules();
    mockSentryModuleLoad.mockClear();

    const reporter = await import("./client-reporter");
    const instrumentation = await import("@/instrumentation-client");

    try {
      vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_PROVIDER", "sentry");
      vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@sentry.io/999");
      vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "0.5");

      reporter.initClientObservability();
      expect(mockSentryInit).not.toHaveBeenCalled();

      instrumentation.onRouterTransitionStart(
        "/en/billing?session_id=cs_123",
        "push",
      );

      const boom = Object.assign(new Error("Sentry crash"), { digest: "dg_1" });
      reporter.reportClientError(boom, {
        scope: "runtime",
        route: "/en/billing",
      });

      await vi.waitFor(() => {
        expect(mockSentryModuleLoad).toHaveBeenCalledTimes(1);
        expect(mockSentryInit).toHaveBeenCalledWith({
          dsn: "https://public@sentry.io/999",
          tracesSampleRate: 0.5,
        });
        expect(mockSentryAddBreadcrumb).toHaveBeenCalledWith(
          expect.objectContaining({
            category: "navigation",
            message: "/en/billing",
          }),
        );
        expect(mockSentryCaptureRouterTransitionStart).toHaveBeenCalledWith(
          "/en/billing",
          "push",
        );
        expect(mockSentryCaptureException).toHaveBeenCalledWith(
          boom,
          expect.objectContaining({
            tags: { scope: "runtime", digest: "dg_1" },
            extra: expect.objectContaining({
              route: "/en/billing",
              digest: "dg_1",
            }),
          }),
        );
      });
    } finally {
      reporter.resetClientReporterState();
    }
  });

  it("captures window error and unhandledrejection events when initialized", () => {
    vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_PROVIDER", "otel");
    const sendBeaconSpy = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: sendBeaconSpy,
    });

    initClientObservability();

    window.dispatchEvent(
      new ErrorEvent("error", {
        error: new Error("Uncaught sync failure"),
        message: "Uncaught sync failure",
      }),
    );

    const rejectionEvent = new Event(
      "unhandledrejection",
    ) as PromiseRejectionEvent;
    Object.defineProperty(rejectionEvent, "reason", {
      value: new Error("Async promise boom"),
    });
    window.dispatchEvent(rejectionEvent);

    expect(sendBeaconSpy).toHaveBeenCalledTimes(2);
  });

  it("never throws even if transport or Sentry throws", () => {
    vi.stubEnv("NEXT_PUBLIC_OBSERVABILITY_PROVIDER", "otel");
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: () => {
        throw new Error("Quota exceeded");
      },
    });
    vi.stubGlobal("fetch", () => {
      throw new Error("Fetch disabled");
    });

    expect(() =>
      reportClientError(new Error("Safe failure"), { scope: "runtime" }),
    ).not.toThrow();
  });
});
