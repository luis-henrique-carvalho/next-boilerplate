import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  checkClientErrorRateLimit,
  extractClientIp,
  resetClientErrorRateLimit,
} from "./client-error-rate-limit.server";

describe("client-error-rate-limit.server", () => {
  beforeEach(() => {
    resetClientErrorRateLimit();
  });

  it("allows up to maxRequests within the sliding window and blocks subsequent requests", () => {
    const baseTime = 1_700_000_000_000;

    for (let i = 0; i < 20; i += 1) {
      const result = checkClientErrorRateLimit("203.0.113.10", {
        now: baseTime + i * 100,
      });
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(20 - (i + 1));
    }

    const blocked = checkClientErrorRateLimit("203.0.113.10", {
      now: baseTime + 5_000,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("isolates rate-limit buckets per IP address", () => {
    const now = 1_700_000_000_000;
    for (let i = 0; i < 20; i += 1) {
      checkClientErrorRateLimit("198.51.100.1", { now });
    }

    expect(checkClientErrorRateLimit("198.51.100.1", { now }).allowed).toBe(
      false,
    );
    expect(checkClientErrorRateLimit("198.51.100.2", { now }).allowed).toBe(
      true,
    );
  });

  it("expires timestamps outside the sliding window and allows new requests", () => {
    const start = 1_700_000_000_000;

    for (let i = 0; i < 20; i += 1) {
      checkClientErrorRateLimit("203.0.113.42", { now: start + i * 100 });
    }

    expect(
      checkClientErrorRateLimit("203.0.113.42", { now: start + 10_000 })
        .allowed,
    ).toBe(false);

    const oneSlotOpened = checkClientErrorRateLimit("203.0.113.42", {
      now: start + 60_001,
    });
    expect(oneSlotOpened.allowed).toBe(true);
    expect(oneSlotOpened.remaining).toBe(0);

    const allExpired = checkClientErrorRateLimit("203.0.113.42", {
      now: start + 62_000,
    });
    expect(allExpired.allowed).toBe(true);
    expect(allExpired.remaining).toBe(18);
  });

  it("resets all tracked IP buckets via resetClientErrorRateLimit()", () => {
    const now = 1_700_000_000_000;
    for (let i = 0; i < 20; i += 1) {
      checkClientErrorRateLimit("203.0.113.55", { now });
    }

    expect(checkClientErrorRateLimit("203.0.113.55", { now }).allowed).toBe(
      false,
    );

    resetClientErrorRateLimit();

    expect(checkClientErrorRateLimit("203.0.113.55", { now }).allowed).toBe(
      true,
    );
  });

  it("extracts client IP from proxy headers with safe fallback", () => {
    expect(
      extractClientIp(
        new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }),
      ),
    ).toBe("203.0.113.5");
    expect(extractClientIp(new Headers({ "x-real-ip": "198.51.100.7" }))).toBe(
      "198.51.100.7",
    );
    expect(
      extractClientIp(new Headers({ "cf-connecting-ip": "192.0.2.9" })),
    ).toBe("192.0.2.9");
    expect(extractClientIp(new Headers())).toBe("unknown");
  });

  it("evicts oldest tracked IP once MAX_TRACKED_KEYS (10_000) is reached", () => {
    const now = 1_700_000_000_000;
    for (let i = 0; i < 20; i += 1) {
      checkClientErrorRateLimit("10.0.0.1", { now });
    }
    expect(checkClientErrorRateLimit("10.0.0.1", { now }).allowed).toBe(false);

    for (let i = 1; i < 10_000; i += 1) {
      checkClientErrorRateLimit(
        `10.0.${Math.floor(i / 256)}.${(i % 256) + 2}`,
        {
          now,
        },
      );
    }

    // Adding the 10_001st distinct IP evicts the oldest key ("10.0.0.1").
    expect(checkClientErrorRateLimit("198.51.100.250", { now }).allowed).toBe(
      true,
    );
    expect(checkClientErrorRateLimit("10.0.0.1", { now }).allowed).toBe(true);
  });
});
