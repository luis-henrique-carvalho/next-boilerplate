import { Writable } from "node:stream";
import { trace, TraceFlags } from "@opentelemetry/api";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { runWithCorrelationContext } from "./context.server";
import { createServerLogger, logger, maskEmail } from "./logger.server";

function createMemoryStream(): {
  stream: Writable;
  entries: () => Array<Record<string, unknown>>;
} {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  return {
    stream,
    entries: () =>
      chunks
        .join("")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe("logger.server", () => {
  it("stays silent by default under NODE_ENV=test", () => {
    expect(logger.level).toBe("silent");
  });

  it("emits structured JSON logs with CorrelationContext and active OpenTelemetry traceId/spanId", () => {
    const { stream, entries } = createMemoryStream();
    const testLogger = createServerLogger({
      level: "info",
      destination: stream,
      serviceName: "notebookai-test",
    });

    const spanContext = {
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      spanId: "00f067aa0ba902b7",
      traceFlags: TraceFlags.SAMPLED,
    };

    const spanSpy = vi
      .spyOn(trace, "getActiveSpan")
      .mockReturnValue(trace.wrapSpanContext(spanContext));

    try {
      runWithCorrelationContext(
        {
          requestId: "req-abc",
          userId: "usr-99",
          locale: "pt-BR",
          source: "api",
        },
        () => {
          testLogger.info({ route: "/api/health" }, "Health check ok");
        },
      );
    } finally {
      spanSpy.mockRestore();
    }

    const [entry] = entries();
    expect(entry).toMatchObject({
      level: "info",
      service: "notebookai-test",
      requestId: "req-abc",
      userId: "usr-99",
      locale: "pt-BR",
      source: "api",
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      spanId: "00f067aa0ba902b7",
      route: "/api/health",
      msg: "Health check ok",
    });
    expect(typeof entry?.time).toBe("string");
  });

  it("falls back to CorrelationContext traceId/spanId when no active OTel span exists", () => {
    const { stream, entries } = createMemoryStream();
    const testLogger = createServerLogger({
      level: "info",
      destination: stream,
    });

    runWithCorrelationContext(
      {
        requestId: "req-job",
        traceId: "11111111111111111111111111111111",
        spanId: "2222222222222222",
      },
      () => {
        testLogger.info("Job started");
      },
    );

    const [entry] = entries();
    expect(entry?.traceId).toBe("11111111111111111111111111111111");
    expect(entry?.spanId).toBe("2222222222222222");
  });

  it("redacts secrets, tokens, cookies, Stripe signatures, and verification URLs", () => {
    const { stream, entries } = createMemoryStream();
    const testLogger = createServerLogger({
      level: "info",
      destination: stream,
    });

    testLogger.info(
      {
        password: "super-secret-password",
        token: "tok_123",
        secret: "sec_123",
        apiKey: "sk_live_123",
        authorization: "Bearer jwt-value",
        cookie: "better-auth.session_token=secret",
        "stripe-signature": "t=123,v1=sig",
        url: "https://app.test/reset-password?token=secret",
        verification: {
          url: "https://app.test/verify?token=secret",
          token: "nested-token",
        },
        headers: {
          authorization: "Bearer nested",
          cookie: "session=nested",
          "stripe-signature": "t=456,v1=nested",
        },
        safeField: "visible",
      },
      "Sensitive payload",
    );

    const [entry] = entries();
    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain("super-secret-password");
    expect(serialized).not.toContain("tok_123");
    expect(serialized).not.toContain("sec_123");
    expect(serialized).not.toContain("sk_live_123");
    expect(serialized).not.toContain("Bearer jwt-value");
    expect(serialized).not.toContain("better-auth.session_token=secret");
    expect(serialized).not.toContain("t=123,v1=sig");
    expect(serialized).not.toContain("https://app.test/reset-password");
    expect(serialized).not.toContain("https://app.test/verify");
    expect(serialized).not.toContain("nested-token");
    expect(serialized).not.toContain("Bearer nested");
    expect(serialized).not.toContain("session=nested");
    expect(serialized).not.toContain("t=456,v1=nested");
    expect(entry?.safeField).toBe("visible");
  });

  it("masks email addresses in production mode and preserves them in non-production", () => {
    expect(maskEmail("ada.lovelace@example.com", true)).toBe(
      "ad***@example.com",
    );
    expect(maskEmail("ab@example.com", true)).toBe("***@example.com");
    expect(maskEmail("ada.lovelace@example.com", false)).toBe(
      "ada.lovelace@example.com",
    );
    expect(maskEmail("not-an-email", true)).toBe("***");
  });
});
