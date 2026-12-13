import { trace, type Span } from "@opentelemetry/api";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockGetCurrentSession = vi.fn();
vi.mock("@/lib/auth/session.server", () => ({
  getCurrentSession: () => mockGetCurrentSession(),
}));

const mockLoggerError = vi.fn();
vi.mock("@/lib/observability/logger.server", () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
  },
}));

import { resetClientErrorRateLimit } from "@/lib/observability/client-error-rate-limit.server";
import { CLIENT_ERROR_LIMITS } from "@/lib/observability/client-error.schemas";
import { POST } from "./route";

function createReportRequest(
  body: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  const serialized = typeof body === "string" ? body : JSON.stringify(body);
  return new NextRequest(
    "http://localhost:3000/api/observability/client-error",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.10",
        ...headers,
      },
      body: serialized,
    },
  );
}

describe("POST /api/observability/client-error", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetClientErrorRateLimit();
    mockGetCurrentSession.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 202 for valid anonymous reports and echoes x-request-id", async () => {
    const fakeSpan = {
      addEvent: vi.fn(),
      recordException: vi.fn(),
      setStatus: vi.fn(),
      setAttribute: vi.fn(),
      end: vi.fn(),
    } as unknown as Span;
    const spanSpy = vi.spyOn(trace, "getActiveSpan").mockReturnValue(fakeSpan);

    const response = await POST(
      createReportRequest(
        {
          name: "TypeError",
          message: "Cannot read properties of undefined",
          digest: "digest_anon_1",
          route: "/en/sign-in",
          scope: "runtime",
          breadcrumbs: [
            {
              type: "navigation",
              route: "/en",
              navigationType: "push",
              timestamp: 1_700_000_000_000,
            },
          ],
        },
        { "x-request-id": "req-client-err-1" },
      ),
    );
    spanSpy.mockRestore();

    expect(response.status).toBe(202);
    expect(response.headers.get("x-request-id")).toBe("req-client-err-1");
    expect(await response.json()).toEqual({ accepted: true });
    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        clientError: expect.objectContaining({
          name: "TypeError",
          message: "Cannot read properties of undefined",
          digest: "digest_anon_1",
          route: "/en/sign-in",
          scope: "runtime",
        }),
      }),
      "Client error reported",
    );
    expect(fakeSpan.addEvent).toHaveBeenCalledWith(
      "client.error",
      expect.objectContaining({
        "client.error.name": "TypeError",
        "client.error.scope": "runtime",
        "client.error.digest": "digest_anon_1",
        "client.error.route": "/en/sign-in",
      }),
    );
  });

  it("never fails when getCurrentSession throws and enriches userId without email/headers when authenticated", async () => {
    mockGetCurrentSession.mockRejectedValueOnce(new Error("Auth unavailable"));
    const anonResponse = await POST(
      createReportRequest({
        name: "Error",
        message: "Pre-login crash",
        scope: "global",
      }),
    );
    expect(anonResponse.status).toBe(202);

    vi.clearAllMocks();
    mockGetCurrentSession.mockResolvedValueOnce({
      user: {
        id: "usr_42",
        name: "Ada",
        email: "ada@example.com",
        emailVerified: true,
        image: null,
      },
      session: {
        id: "ses_42",
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const authedResponse = await POST(
      createReportRequest(
        {
          name: "Error",
          message: "Failed with Bearer secret_token_xyz on /verify?token=tok_1",
          route: "/en/reset-password?token=reset_secret",
          scope: "app",
        },
        {
          authorization: "Bearer top_secret_header",
          cookie: "better-auth.session_token=secret_cookie",
        },
      ),
    );

    expect(authedResponse.status).toBe(202);
    const loggedPayload = JSON.stringify(mockLoggerError.mock.calls[0]?.[0]);
    expect(loggedPayload).toContain("usr_42");
    expect(loggedPayload).not.toContain("ada@example.com");
    expect(loggedPayload).not.toContain("top_secret_header");
    expect(loggedPayload).not.toContain("secret_cookie");
    expect(loggedPayload).not.toContain("secret_token_xyz");
    expect(loggedPayload).not.toContain("tok_1");
    expect(loggedPayload).not.toContain("reset_secret");
  });

  it("returns 400 on malformed JSON, invalid Zod payload, or oversized body", async () => {
    const badJson = await POST(createReportRequest("{broken"));
    expect(badJson.status).toBe(400);

    const invalidZod = await POST(
      createReportRequest({
        name: "Error",
        message: "a".repeat(CLIENT_ERROR_LIMITS.maxMessageLength + 1),
        scope: "runtime",
      }),
    );
    expect(invalidZod.status).toBe(400);

    const unknownField = await POST(
      createReportRequest({
        name: "Error",
        message: "Valid",
        scope: "runtime",
        unexpected: true,
      }),
    );
    expect(unknownField.status).toBe(400);

    const oversizedBody = await POST(
      createReportRequest({
        name: "Error",
        message: "x",
        stack: "y".repeat(CLIENT_ERROR_LIMITS.maxPayloadBytes + 500),
        scope: "runtime",
      }),
    );
    expect(oversizedBody.status).toBe(400);

    const oversizedHeader = await POST(
      createReportRequest(
        { name: "Error", message: "ok", scope: "runtime" },
        { "content-length": String(CLIENT_ERROR_LIMITS.maxPayloadBytes + 1) },
      ),
    );
    expect(oversizedHeader.status).toBe(400);
    expect(mockLoggerError).not.toHaveBeenCalled();
  });

  it("aborts chunked streams without content-length as soon as cumulative bytes exceed maxPayloadBytes", async () => {
    let chunksPulled = 0;
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        if (chunksPulled === 1) {
          controller.enqueue(encoder.encode('{"name":"Error","message":"'));
          return;
        }
        if (chunksPulled === 2) {
          controller.enqueue(
            encoder.encode("a".repeat(CLIENT_ERROR_LIMITS.maxPayloadBytes + 1)),
          );
          return;
        }
        throw new Error("Stream should have been aborted before chunk 3");
      },
    });

    const request = new NextRequest(
      "http://localhost:3000/api/observability/client-error",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.11",
        },
        body: stream,
        duplex: "half",
      } as NonNullable<ConstructorParameters<typeof NextRequest>[1]> & {
        duplex: "half";
      },
    );

    expect(request.headers.get("content-length")).toBeNull();
    const response = await POST(request);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Payload too large" });
    expect(chunksPulled).toBe(2);
    expect(mockLoggerError).not.toHaveBeenCalled();
  });

  it("enforces per-IP rate limiting and returns 429 with Retry-After", async () => {
    for (let i = 0; i < 20; i += 1) {
      const res = await POST(
        createReportRequest(
          { name: "Error", message: `Crash ${i}`, scope: "runtime" },
          { "x-forwarded-for": "198.51.100.88" },
        ),
      );
      expect(res.status).toBe(202);
    }

    const limited = await POST(
      createReportRequest(
        { name: "Error", message: "Crash 21", scope: "runtime" },
        { "x-forwarded-for": "198.51.100.88" },
      ),
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThanOrEqual(
      1,
    );
  });
});
