import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/session.server", () => ({
  getCurrentSession: vi.fn(),
}));

vi.mock("@/lib/inngest/client", () => ({
  inngest: {
    send: vi.fn(),
  },
}));

import { inngest } from "@/lib/inngest/client";
import {
  getCorrelationContext,
  runWithCorrelationContext,
  type CorrelationContext,
} from "@/lib/observability/context.server";
import { logger } from "@/lib/observability/logger.server";
import { getCurrentSession } from "@/lib/auth/session.server";
import { triggerAiInferenceAction } from "./ai.actions";

const mockGetCurrentSession = vi.mocked(getCurrentSession);
const mockInngestSend = vi.mocked(inngest.send);

function createAuthenticatedSession(userId = "user_123") {
  return {
    user: {
      id: userId,
      name: "Ada Lovelace",
      email: "ada@example.com",
      emailVerified: true,
      image: null,
    },
    session: {
      id: "sess_123",
      expiresAt: new Date(Date.now() + 60_000),
    },
  };
}

describe("triggerAiInferenceAction", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("rejects unauthenticated callers without enqueuing an Inngest event", async () => {
    mockGetCurrentSession.mockResolvedValueOnce(null);

    const result = await triggerAiInferenceAction({
      prompt: "Hello world",
    });

    expect(result).toEqual({
      ok: false,
      code: "UNAUTHORIZED",
      error: "Authentication is required to trigger AI inference.",
    });
    expect(mockInngestSend).not.toHaveBeenCalled();
  });

  it("rejects invalid payloads via Zod before checking keys or sending events", async () => {
    mockGetCurrentSession.mockResolvedValueOnce(createAuthenticatedSession());

    const result = await triggerAiInferenceAction({
      prompt: "   ",
      temperature: 5,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("VALIDATION_ERROR");
      expect(result.error).toBeTruthy();
    }
    expect(mockInngestSend).not.toHaveBeenCalled();
  });

  it("returns CONFIGURATION_ERROR when the selected provider API key is missing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    mockGetCurrentSession.mockResolvedValueOnce(createAuthenticatedSession());

    const result = await triggerAiInferenceAction({
      prompt: "Summarize this text.",
      provider: "gemini",
    });

    expect(result).toEqual({
      ok: false,
      code: "CONFIGURATION_ERROR",
      error: 'Missing GEMINI_API_KEY for AI provider "gemini".',
    });
    expect(mockInngestSend).not.toHaveBeenCalled();
  });

  it("enqueues app/ai.infer with sanitized payload and server userId when valid", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test-key");
    mockGetCurrentSession.mockResolvedValueOnce(
      createAuthenticatedSession("user_abc"),
    );
    mockInngestSend.mockResolvedValueOnce({
      ids: ["evt_001"],
    });

    const result = await triggerAiInferenceAction({
      prompt: "  Draft a short summary.  ",
      systemPrompt: "  Keep it factual. ",
      provider: "openai",
      model: "gpt-4o-mini",
      temperature: 0.4,
      maxTokens: 300,
      metadata: { source: "unit-test" },
    });

    expect(mockInngestSend).toHaveBeenCalledWith({
      name: "app/ai.infer",
      data: {
        prompt: "Draft a short summary.",
        systemPrompt: "Keep it factual.",
        provider: "openai",
        model: "gpt-4o-mini",
        temperature: 0.4,
        maxTokens: 300,
        metadata: { source: "unit-test" },
        userId: "user_abc",
      },
    });

    expect(result).toEqual({
      ok: true,
      eventIds: ["evt_001"],
    });
  });

  it("logs structured warnings/info/errors without exposing prompt, systemPrompt, or apiKey and propagates CorrelationContext", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});

    // 1. Unauthorized
    mockGetCurrentSession.mockResolvedValueOnce(null);
    await triggerAiInferenceAction({
      prompt: "Secret unauthorized prompt",
      systemPrompt: "Secret unauthorized system",
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({ code: "UNAUTHORIZED" }),
      expect.any(String),
    );

    // 2. Validation error
    mockGetCurrentSession.mockResolvedValueOnce(
      createAuthenticatedSession("user_val"),
    );
    await triggerAiInferenceAction({
      prompt: "   ",
      systemPrompt: "Secret validation system",
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "VALIDATION_ERROR",
        userId: "user_val",
      }),
      expect.any(String),
    );

    // 3. Configuration error
    vi.stubEnv("GEMINI_API_KEY", "");
    mockGetCurrentSession.mockResolvedValueOnce(
      createAuthenticatedSession("user_cfg"),
    );
    await triggerAiInferenceAction({
      prompt: "Secret config prompt",
      provider: "gemini",
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "CONFIGURATION_ERROR",
        provider: "gemini",
        userId: "user_cfg",
      }),
      expect.any(String),
    );

    // 4. Enqueue success with active CorrelationContext
    vi.stubEnv("OPENAI_API_KEY", "sk-secret-ai-key");
    mockGetCurrentSession.mockResolvedValueOnce(
      createAuthenticatedSession("user_ok"),
    );
    let observedContext: CorrelationContext | undefined;
    mockInngestSend.mockImplementationOnce(async () => {
      observedContext = { ...getCorrelationContext() };
      return { ids: ["evt_ok_1"] };
    });

    await runWithCorrelationContext({ requestId: "req_ai_action_1" }, () =>
      triggerAiInferenceAction({
        prompt: "Secret success prompt",
        systemPrompt: "Secret success system",
        provider: "openai",
        model: "gpt-4o-mini",
      }),
    );

    expect(observedContext).toMatchObject({
      requestId: "req_ai_action_1",
      userId: "user_ok",
    });
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        eventIds: ["evt_ok_1"],
        provider: "openai",
        model: "gpt-4o-mini",
        userId: "user_ok",
      }),
      expect.any(String),
    );

    // 5. Enqueue failure
    mockGetCurrentSession.mockResolvedValueOnce(
      createAuthenticatedSession("user_err"),
    );
    const sendErr = new Error("Queue unavailable");
    mockInngestSend.mockRejectedValueOnce(sendErr);

    await expect(
      triggerAiInferenceAction({
        prompt: "Secret error prompt",
        provider: "openai",
        model: "gpt-4o-mini",
      }),
    ).rejects.toThrow("Queue unavailable");

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        err: sendErr,
        provider: "openai",
        model: "gpt-4o-mini",
        userId: "user_err",
      }),
      expect.any(String),
    );

    const allLogs = JSON.stringify([
      ...warnSpy.mock.calls,
      ...infoSpy.mock.calls,
      ...errorSpy.mock.calls,
    ]);
    for (const secret of [
      "sk-secret-ai-key",
      "Secret unauthorized prompt",
      "Secret unauthorized system",
      "Secret validation system",
      "Secret config prompt",
      "Secret success prompt",
      "Secret success system",
      "Secret error prompt",
    ]) {
      expect(allLogs).not.toContain(secret);
    }
  });
});
