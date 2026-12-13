import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockGetCurrentSession = vi.fn();
const mockEmailsSend = vi.fn();

vi.mock("@/lib/auth/session.server", () => ({
  getCurrentSession: () => mockGetCurrentSession(),
}));

vi.mock("@/lib/email/resend", () => ({
  resend: {
    emails: {
      send: (...args: unknown[]) => mockEmailsSend(...args),
    },
  },
}));

import {
  getCorrelationContext,
  type CorrelationContext,
} from "@/lib/observability/context.server";
import { logger } from "@/lib/observability/logger.server";
import { POST } from "./route";

describe("POST /api/emails/send", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEmailsSend.mockResolvedValue({
      data: { id: "email_123" },
      error: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("returns 401 when caller is unauthenticated", async () => {
    mockGetCurrentSession.mockResolvedValue(null);

    const request = new Request("http://localhost:3000/api/emails/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-request-id": "req-unauth-1",
      },
      body: JSON.stringify({
        to: "ada@example.com",
        subject: "Hello",
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(401);
    expect(response.headers.get("x-request-id")).toBe("req-unauth-1");
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(mockEmailsSend).not.toHaveBeenCalled();
  });

  it("returns 400 on malformed JSON or invalid Zod payload", async () => {
    mockGetCurrentSession.mockResolvedValue({
      user: { id: "usr_1", email: "ada@example.com" },
      session: { id: "ses_1" },
    });

    const badJsonResponse = await POST(
      new Request("http://localhost:3000/api/emails/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json",
      }),
    );
    expect(badJsonResponse.status).toBe(400);

    const invalidPayloadResponse = await POST(
      new Request("http://localhost:3000/api/emails/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: "not-an-email",
          subject: "",
        }),
      }),
    );
    expect(invalidPayloadResponse.status).toBe(400);
    expect(mockEmailsSend).not.toHaveBeenCalled();
  });

  it("sends email using RESEND_FROM_EMAIL when authenticated and logs structured info with masked recipients in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RESEND_FROM_EMAIL", "Support <support@next-boilerplate.test>");
    const infoSpy = vi.spyOn(logger, "info");
    let observedContext: CorrelationContext | undefined;
    mockEmailsSend.mockImplementationOnce(async () => {
      observedContext = { ...getCorrelationContext() };
      return {
        data: { id: "email_123" },
        error: null,
      };
    });
    mockGetCurrentSession.mockResolvedValue({
      user: { id: "usr_1", email: "ada@example.com" },
      session: { id: "ses_1" },
    });

    const response = await POST(
      new Request("http://localhost:3000/api/emails/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: "ada@example.com",
          subject: "Welcome",
          html: "<p>Welcome!</p>",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(observedContext?.userId).toBe("usr_1");
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(mockEmailsSend).toHaveBeenCalledWith({
      from: "Support <support@next-boilerplate.test>",
      to: "ada@example.com",
      subject: "Welcome",
      html: "<p>Welcome!</p>",
    });
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "usr_1",
        to: ["ad***@example.com"],
        emailId: "email_123",
      }),
      expect.any(String),
    );
  });

  it("falls back to safe default sender when RESEND_FROM_EMAIL is unset", async () => {
    vi.stubEnv("RESEND_FROM_EMAIL", "");
    mockGetCurrentSession.mockResolvedValue({
      user: { id: "usr_1", email: "ada@example.com" },
      session: { id: "ses_1" },
    });

    const response = await POST(
      new Request("http://localhost:3000/api/emails/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: "ada@example.com",
          subject: "Welcome",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mockEmailsSend).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "Next-Boilerplate <onboarding@resend.dev>",
        html: "<p>Hello from Next-Boilerplate!</p>",
      }),
    );
  });

  it("logs structured error with masked recipients and returns 500 when Resend throws", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const errorSpy = vi.spyOn(logger, "error");
    mockGetCurrentSession.mockResolvedValue({
      user: { id: "usr_1", email: "ada@example.com" },
      session: { id: "ses_1" },
    });
    mockEmailsSend.mockRejectedValue(new Error("Resend service unavailable"));

    const response = await POST(
      new Request("http://localhost:3000/api/emails/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: ["ada@example.com", "grace@example.com"],
          subject: "Alert",
        }),
      }),
    );

    expect(response.status).toBe(500);
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(await response.json()).toEqual({
      error: "Resend service unavailable",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: expect.any(Error),
        userId: "usr_1",
        to: ["ad***@example.com", "gr***@example.com"],
      }),
      expect.any(String),
    );
  });
});
