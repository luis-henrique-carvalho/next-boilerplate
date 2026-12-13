import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  getCorrelationContext,
  type CorrelationContext,
} from "@/lib/observability/context.server";
import { logger } from "@/lib/observability/logger.server";

const mockGetCurrentSession = vi.fn();
const mockInngestSend = vi.fn();

vi.mock("@/lib/auth/session.server", () => ({
  getCurrentSession: () => mockGetCurrentSession(),
}));

vi.mock("@/lib/inngest/client", () => ({
  inngest: {
    send: (...args: unknown[]) => mockInngestSend(...args),
  },
}));

import { POST } from "./route";

describe("POST /api/inngest/trigger", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInngestSend.mockResolvedValue({ ids: ["evt_123"] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when caller is unauthenticated", async () => {
    mockGetCurrentSession.mockResolvedValue(null);

    const response = await POST(
      new Request("http://localhost:3000/api/inngest/trigger", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ taskId: "task_1" }),
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(mockInngestSend).not.toHaveBeenCalled();
  });

  it("returns 400 on malformed JSON or invalid Zod payload", async () => {
    mockGetCurrentSession.mockResolvedValue({
      user: { id: "usr_1", email: "ada@example.com" },
      session: { id: "ses_1" },
    });

    const badJsonResponse = await POST(
      new Request("http://localhost:3000/api/inngest/trigger", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{broken",
      }),
    );
    expect(badJsonResponse.status).toBe(400);

    const invalidPayloadResponse = await POST(
      new Request("http://localhost:3000/api/inngest/trigger", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ taskId: "" }),
      }),
    );
    expect(invalidPayloadResponse.status).toBe(400);
    expect(mockInngestSend).not.toHaveBeenCalled();
  });

  it("enqueues an Inngest event when authenticated with valid payload", async () => {
    mockGetCurrentSession.mockResolvedValue({
      user: { id: "usr_1", email: "ada@example.com" },
      session: { id: "ses_1" },
    });

    const response = await POST(
      new Request("http://localhost:3000/api/inngest/trigger", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          taskId: "task_abc",
          message: "Process report",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.success).toBe(true);
    expect(json.taskId).toBe("task_abc");
    expect(mockInngestSend).toHaveBeenCalledWith({
      name: "app/task.process",
      data: expect.objectContaining({
        taskId: "task_abc",
        userId: "usr_1",
        message: "Process report",
      }),
    });
  });

  it("propagates x-request-id, binds CorrelationContext, and logs enqueue success", async () => {
    mockGetCurrentSession.mockResolvedValue({
      user: { id: "usr_1", email: "ada@example.com" },
      session: { id: "ses_1" },
    });
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => {});
    let observedContext: CorrelationContext | undefined;
    mockInngestSend.mockImplementationOnce(async () => {
      observedContext = { ...getCorrelationContext() };
      return { ids: ["evt_obs_1"] };
    });

    const response = await POST(
      new NextRequest("http://localhost:3000/api/inngest/trigger", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-request-id": "req-trigger-123",
        },
        body: JSON.stringify({ taskId: "task_obs" }),
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe("req-trigger-123");
    expect(observedContext).toMatchObject({
      requestId: "req-trigger-123",
      userId: "usr_1",
      source: "inngest-trigger",
    });
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: "task_obs",
        userId: "usr_1",
        eventIds: ["evt_obs_1"],
      }),
      expect.any(String),
    );
  });

  it("logs structured error and preserves 500 JSON contract when enqueue fails", async () => {
    mockGetCurrentSession.mockResolvedValue({
      user: { id: "usr_1", email: "ada@example.com" },
      session: { id: "ses_1" },
    });
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const sendError = new Error("Inngest unreachable");
    mockInngestSend.mockRejectedValueOnce(sendError);

    const response = await POST(
      new NextRequest("http://localhost:3000/api/inngest/trigger", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-request-id": "req-trigger-err",
        },
        body: JSON.stringify({ taskId: "task_fail" }),
      }),
    );

    expect(response.status).toBe(500);
    expect(response.headers.get("x-request-id")).toBe("req-trigger-err");
    expect(await response.json()).toEqual({ error: "Inngest unreachable" });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: sendError,
        taskId: "task_fail",
        userId: "usr_1",
      }),
      expect.any(String),
    );
  });
});
