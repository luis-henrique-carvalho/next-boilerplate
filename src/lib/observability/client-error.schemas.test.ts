import { describe, expect, it } from "vitest";
import {
  CLIENT_ERROR_LIMITS,
  clientErrorReportSchema,
  sanitizeClientErrorText,
  sanitizeRoute,
} from "./client-error.schemas";

describe("client-error.schemas", () => {
  it("accepts a valid ClientErrorReport with bounded fields and breadcrumbs", () => {
    const parsed = clientErrorReportSchema.safeParse({
      name: "TypeError",
      message: "Cannot read properties of undefined",
      stack: "TypeError: Cannot read properties\n    at App (app.tsx:10:2)",
      digest: "err_digest_123",
      route: "/en/dashboard",
      scope: "app",
      timestamp: 1_700_000_000_000,
      breadcrumbs: [
        {
          type: "navigation",
          route: "/en/sign-in",
          navigationType: "push",
          timestamp: 1_699_999_999_000,
        },
        {
          type: "navigation",
          route: "/en/dashboard",
          navigationType: "replace",
          timestamp: 1_700_000_000_000,
        },
      ],
    });

    expect(parsed.success).toBe(true);
  });

  it("accepts all supported error boundary and runtime scopes", () => {
    const scopes = [
      "runtime",
      "app",
      "global",
      "window",
      "unhandledrejection",
    ] as const;

    for (const scope of scopes) {
      const result = clientErrorReportSchema.safeParse({
        name: "Error",
        message: "Failure",
        scope,
      });
      expect(result.success).toBe(true);
    }
  });

  it("rejects unknown fields via strict object validation", () => {
    const result = clientErrorReportSchema.safeParse({
      name: "Error",
      message: "Failure",
      scope: "runtime",
      extraSecret: "should-not-pass",
    });

    expect(result.success).toBe(false);
  });

  it("rejects oversized message, name, stack, digest, route, and >10 breadcrumbs", () => {
    expect(
      clientErrorReportSchema.safeParse({
        name: "a".repeat(CLIENT_ERROR_LIMITS.maxNameLength + 1),
        message: "ok",
        scope: "runtime",
      }).success,
    ).toBe(false);

    expect(
      clientErrorReportSchema.safeParse({
        name: "Error",
        message: "a".repeat(CLIENT_ERROR_LIMITS.maxMessageLength + 1),
        scope: "runtime",
      }).success,
    ).toBe(false);

    expect(
      clientErrorReportSchema.safeParse({
        name: "Error",
        message: "ok",
        stack: "s".repeat(CLIENT_ERROR_LIMITS.maxStackLength + 1),
        scope: "runtime",
      }).success,
    ).toBe(false);

    expect(
      clientErrorReportSchema.safeParse({
        name: "Error",
        message: "ok",
        digest: "d".repeat(CLIENT_ERROR_LIMITS.maxDigestLength + 1),
        scope: "runtime",
      }).success,
    ).toBe(false);

    expect(
      clientErrorReportSchema.safeParse({
        name: "Error",
        message: "ok",
        route: `/${"r".repeat(CLIENT_ERROR_LIMITS.maxRouteLength)}`,
        scope: "runtime",
      }).success,
    ).toBe(false);

    expect(
      clientErrorReportSchema.safeParse({
        name: "Error",
        message: "ok",
        scope: "runtime",
        breadcrumbs: Array.from(
          { length: CLIENT_ERROR_LIMITS.maxBreadcrumbs + 1 },
          (_, idx) => ({
            type: "navigation" as const,
            route: `/step/${idx}`,
            timestamp: 1_700_000_000_000 + idx,
          }),
        ),
      }).success,
    ).toBe(false);
  });

  it("sanitizes routes by stripping origin, query string, hash, and enforcing length cap", () => {
    expect(
      sanitizeRoute(
        "https://app.example.com/en/reset-password?token=secret_123#top",
      ),
    ).toBe("/en/reset-password");
    expect(sanitizeRoute("/pt-BR/billing?session_id=cs_test_123")).toBe(
      "/pt-BR/billing",
    );
    expect(sanitizeRoute("   ")).toBe("/");
    expect(sanitizeRoute(`/${"a".repeat(400)}`)).toHaveLength(
      CLIENT_ERROR_LIMITS.maxRouteLength,
    );
  });

  it("redacts Bearer tokens and sensitive query parameters from error text", () => {
    const raw =
      "Request failed for https://app.test/verify?token=abc123&next=/home with Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig";
    const sanitized = sanitizeClientErrorText(raw, 500);

    expect(sanitized).not.toContain("abc123");
    expect(sanitized).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(sanitized).toContain("token=[REDACTED]");
    expect(sanitized).toContain("Bearer [REDACTED]");
  });
});
