import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockWithSpan = vi.fn(
  async (
    _name: string,
    _attributes: Record<string, unknown>,
    fn: (span: { setAttribute: ReturnType<typeof vi.fn> }) => Promise<unknown>,
  ) => fn({ setAttribute: vi.fn() }),
);
vi.mock("./tracer.server", () => ({
  withSpan: (
    name: string,
    attributes: Record<string, unknown>,
    fn: (span: { setAttribute: ReturnType<typeof vi.fn> }) => Promise<unknown>,
  ) => mockWithSpan(name, attributes, fn),
}));

import { withObservability } from "./api-route.server";
import { getCorrelationContext } from "./context.server";
import { reportServerError } from "./error-reporter.server";
import { logger } from "./logger.server";

describe("api-route.server (withObservability)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("supports zero-arg route handlers, generates x-request-id, and binds CorrelationContext", async () => {
    const handler = withObservability(
      async () => {
        const ctx = getCorrelationContext();
        return NextResponse.json({
          requestId: ctx?.requestId,
          source: ctx?.source,
        });
      },
      { route: "/api/health" },
    );

    const response = await handler();
    const headerId = response.headers.get("x-request-id");
    const body = (await response.json()) as {
      requestId: string;
      source: string;
    };

    expect(headerId).toBeTruthy();
    expect(body.requestId).toBe(headerId);
    expect(body.source).toBe("api");
    expect(mockWithSpan).toHaveBeenCalledWith(
      "HTTP GET /api/health",
      expect.objectContaining({
        "http.route": "/api/health",
        "http.method": "GET",
        "request.id": headerId,
      }),
      expect.any(Function),
    );
  });

  it("preserves incoming x-request-id and passes route context params through", async () => {
    const handler = withObservability(
      async (
        req: NextRequest,
        context: { params: Promise<{ slug: string }> },
      ) => {
        const { slug } = await context.params;
        return new Response(
          JSON.stringify({
            slug,
            method: req.method,
            requestId: getCorrelationContext()?.requestId,
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        );
      },
      { route: "/api/items/[slug]", source: "api-items" },
    );

    const req = new NextRequest("http://localhost:3000/api/items/hello", {
      method: "POST",
      headers: { "x-request-id": "incoming-req-777" },
    });

    const response = await handler(req, {
      params: Promise.resolve({ slug: "hello" }),
    });

    expect(response.status).toBe(201);
    expect(response.headers.get("x-request-id")).toBe("incoming-req-777");
    expect(await response.json()).toEqual({
      slug: "hello",
      method: "POST",
      requestId: "incoming-req-777",
    });
  });

  it("reports uncaught handler errors, deduplicates subsequent reportServerError calls, and rethrows", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const boom = new Error("Unexpected route crash");
    const handler = withObservability(
      async (_req: NextRequest) => {
        throw boom;
      },
      { route: "/api/webhooks/stripe" },
    );

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: { "x-request-id": "req-err-1" },
    });

    await expect(handler(req)).rejects.toThrow("Unexpected route crash");
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: boom,
        source: "api",
        route: "/api/webhooks/stripe",
        method: "POST",
        requestId: "req-err-1",
      }),
      "Server error captured",
    );

    await reportServerError(boom, {
      source: "next-instrumentation",
      path: "/api/webhooks/stripe",
      method: "POST",
      routeType: "route",
      requestId: "req-err-1",
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
