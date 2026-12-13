import { describe, expect, it } from "vitest";
import { sanitizeHeaders, sanitizeSensitiveText } from "./sanitize";

describe("sanitize", () => {
  describe("sanitizeHeaders", () => {
    it("returns an empty object when headers are undefined", () => {
      expect(sanitizeHeaders(undefined)).toEqual({});
    });

    it("strips sensitive headers case-insensitively while preserving safe headers", () => {
      expect(
        sanitizeHeaders({
          "x-request-id": "req-123",
          "content-type": "application/json",
          Authorization: "Bearer super-secret",
          Cookie: "better-auth.session_token=secret",
          "Set-Cookie": ["a=1", "b=2"],
          "Stripe-Signature": "t=1,v1=sig",
          "X-API-Key": "sk_live_abc",
        }),
      ).toEqual({
        "x-request-id": "req-123",
        "content-type": "application/json",
      });
    });
  });

  describe("sanitizeSensitiveText", () => {
    it("scrubs postgres and postgresql connection string credentials", () => {
      const input =
        "Failed connecting to postgresql://postgres:mySecretPass@db.internal:5432/app and postgres://admin:p@ss@10.0.0.1/main";
      const result = sanitizeSensitiveText(input);

      expect(result).not.toContain("mySecretPass");
      expect(result).not.toContain("admin:p@ss");
      expect(result).toContain("postgresql://[REDACTED]@db.internal:5432/app");
      expect(result).toContain("postgres://[REDACTED]@10.0.0.1/main");
    });

    it("scrubs Bearer tokens", () => {
      const input =
        "Upstream error: Authorization Bearer eyJhbGciOiJIUzI1NiJ9.a.b";
      const result = sanitizeSensitiveText(input);

      expect(result).not.toContain("eyJhbGciOiJIUzI1NiJ9");
      expect(result).toContain("Bearer [REDACTED]");
    });

    it("scrubs sensitive query parameters such as token, key, and secret", () => {
      const input =
        "GET https://app.example.com/callback?token=tok_123&key=api_456&secret=sec_789&page=2#frag";
      const result = sanitizeSensitiveText(input);

      expect(result).not.toContain("tok_123");
      expect(result).not.toContain("api_456");
      expect(result).not.toContain("sec_789");
      expect(result).toContain("token=[REDACTED]");
      expect(result).toContain("key=[REDACTED]");
      expect(result).toContain("secret=[REDACTED]");
      expect(result).toContain("page=2");
    });
  });
});
