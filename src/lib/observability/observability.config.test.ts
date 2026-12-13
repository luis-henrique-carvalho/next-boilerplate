import { describe, expect, it } from "vitest";
import {
  getObservabilityConfig,
  getPublicObservabilityConfig,
  parseObservabilityProvider,
} from "./observability.config";

describe("observability.config", () => {
  describe("parseObservabilityProvider", () => {
    it("defaults to none when unset, empty, or unknown", () => {
      expect(parseObservabilityProvider(undefined)).toBe("none");
      expect(parseObservabilityProvider("")).toBe("none");
      expect(parseObservabilityProvider("  ")).toBe("none");
      expect(parseObservabilityProvider("datadog")).toBe("none");
    });

    it("parses valid providers case-insensitively", () => {
      expect(parseObservabilityProvider("none")).toBe("none");
      expect(parseObservabilityProvider("otel")).toBe("otel");
      expect(parseObservabilityProvider(" OTEL ")).toBe("otel");
      expect(parseObservabilityProvider("sentry")).toBe("sentry");
      expect(parseObservabilityProvider("Sentry")).toBe("sentry");
    });
  });

  describe("getObservabilityConfig", () => {
    it("resolves zero-config defaults cleanly under NODE_ENV=test", () => {
      const config = getObservabilityConfig({ NODE_ENV: "test" });

      expect(config).toEqual({
        provider: "none",
        logLevel: "silent",
        serviceName: "next-boilerplate",
        sentryDsn: undefined,
        sentryTracesSampleRate: 1,
        isTest: true,
        isProduction: false,
      });
    });

    it("resolves production defaults and clamps numeric overrides", () => {
      const config = getObservabilityConfig({
        NODE_ENV: "production",
        OBSERVABILITY_PROVIDER: "sentry",
        LOG_LEVEL: "warn",
        OTEL_SERVICE_NAME: "next-boilerplate-prod",
        SENTRY_DSN: "https://key@sentry.io/123",
        SENTRY_TRACES_SAMPLE_RATE: "0.25",
      });

      expect(config).toEqual({
        provider: "sentry",
        logLevel: "warn",
        serviceName: "next-boilerplate-prod",
        sentryDsn: "https://key@sentry.io/123",
        sentryTracesSampleRate: 0.25,
        isTest: false,
        isProduction: true,
      });
    });

    it("falls back safely on invalid log levels and out-of-range numeric values", () => {
      const config = getObservabilityConfig({
        NODE_ENV: "production",
        OBSERVABILITY_PROVIDER: "otel",
        LOG_LEVEL: "verbose",
        SENTRY_TRACES_SAMPLE_RATE: "5",
      });

      expect(config.provider).toBe("otel");
      expect(config.logLevel).toBe("info");
      expect(config.sentryTracesSampleRate).toBe(1);
    });

    it("derives default serviceName from NEXT_PUBLIC_APP_NAME when OTEL_SERVICE_NAME is unset", () => {
      const config = getObservabilityConfig({
        NODE_ENV: "test",
        NEXT_PUBLIC_APP_NAME: "Acme Studio",
      });

      expect(config.serviceName).toBe("acme-studio");
    });
  });

  describe("getPublicObservabilityConfig", () => {
    it("resolves client-safe public provider config defaulting to none", () => {
      expect(getPublicObservabilityConfig({})).toEqual({
        provider: "none",
        sentryDsn: undefined,
        sentryTracesSampleRate: 1,
      });

      expect(
        getPublicObservabilityConfig({
          NODE_ENV: "production",
          NEXT_PUBLIC_OBSERVABILITY_PROVIDER: "otel",
          NEXT_PUBLIC_SENTRY_DSN: "https://public@sentry.io/456",
          NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: "0.2",
        }),
      ).toEqual({
        provider: "otel",
        sentryDsn: "https://public@sentry.io/456",
        sentryTracesSampleRate: 0.2,
      });
    });
  });
});
