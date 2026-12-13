import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockAuthHandler = vi.fn();

vi.mock("@/lib/auth/auth.server", () => ({
  auth: {
    handler: (request: Request) => mockAuthHandler(request),
  },
}));

import { GET, POST } from "./route";

describe("/api/auth/[...better-auth]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("wraps GET handler with observability and echoes x-request-id", async () => {
    mockAuthHandler.mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const request = new Request("http://localhost:3000/api/auth/get-session", {
      method: "GET",
      headers: { "x-request-id": "req-auth-get-1" },
    });

    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe("req-auth-get-1");
    expect(await response.json()).toEqual({ ok: true });
    expect(mockAuthHandler).toHaveBeenCalledWith(request);
  });

  it("wraps POST handler with observability and generates x-request-id when absent", async () => {
    mockAuthHandler.mockResolvedValue(
      new Response(JSON.stringify({ signedIn: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const request = new Request(
      "http://localhost:3000/api/auth/sign-in/email",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "ada@example.com" }),
      },
    );

    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(await response.json()).toEqual({ signedIn: true });
    expect(mockAuthHandler).toHaveBeenCalledWith(request);
  });
});
