import { trace, TraceFlags, type Span, type Tracer } from "@opentelemetry/api";
import { Inngest, NonRetriableError } from "inngest";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET as inngestGet } from "@/app/api/inngest/route";

import {
  getCorrelationContext,
  runWithCorrelationContext,
  type CorrelationContext,
} from "@/lib/observability/context.server";
import { logger } from "@/lib/observability/logger.server";
import { resend } from "@/lib/email/resend";
import { inngestCorrelationMiddleware } from "./client";
import {
  extractCorrelationFromEventData,
  taskProcessEventDataSchema,
  userWelcomeEventDataSchema,
} from "./events";
import {
  dailySyncScheduledJob,
  executeAiInference,
  executeDailyMaintenance,
  executeTaskBackgroundJob,
  executeWelcomeEmail,
  processTaskBackgroundJob,
  runAiInferenceJob,
  sendWelcomeEmailJob,
} from "./functions";

function createMockStep() {
  const openaiModel = vi.fn((opts: unknown) => ({
    format: "openai-chat" as const,
    options: opts,
  }));
  const geminiModel = vi.fn((opts: unknown) => ({
    format: "gemini" as const,
    options: opts,
  }));
  const anthropicModel = vi.fn((opts: unknown) => ({
    format: "anthropic" as const,
    options: opts,
  }));

  const infer = vi.fn();
  const run = vi.fn(
    async <T>(_id: string, fn: () => Promise<T> | T): Promise<T> => fn(),
  );

  return {
    run,
    ai: {
      infer,
      models: {
        openai: openaiModel,
        gemini: geminiModel,
        anthropic: anthropicModel,
      },
    },
  };
}

describe("runAiInferenceJob", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("configures the Inngest function with expected id", () => {
    expect(runAiInferenceJob.id()).toBe("ai-infer-job");
  });

  it("runs OpenAI inference via step.ai.infer and returns normalized result", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-openai-test");
    const step = createMockStep();

    step.ai.infer.mockResolvedValueOnce({
      choices: [{ message: { content: "Durable OpenAI answer" } }],
      usage: {
        prompt_tokens: 8,
        completion_tokens: 12,
        total_tokens: 20,
      },
    });

    const result = await executeAiInference({
      event: {
        data: {
          prompt: "Explain idempotency",
          systemPrompt: "Be concise",
          provider: "openai",
          model: "gpt-4o-mini",
          temperature: 0.3,
          maxTokens: 200,
          userId: "user_1",
        },
      },
      step: step as unknown as Parameters<typeof executeAiInference>[0]["step"],
    });

    expect(step.run).toHaveBeenCalledWith(
      "validate-and-prepare",
      expect.any(Function),
    );
    const prepared = await step.run.mock.results[0]?.value;
    expect(prepared).not.toHaveProperty("apiKey");

    expect(step.ai.models.openai).toHaveBeenCalledWith({
      model: "gpt-4o-mini",
      apiKey: "sk-openai-test",
    });
    expect(step.ai.infer).toHaveBeenCalledWith("generate-completion", {
      model: expect.objectContaining({ format: "openai-chat" }),
      body: {
        messages: [
          { role: "system", content: "Be concise" },
          { role: "user", content: "Explain idempotency" },
        ],
        temperature: 0.3,
        max_completion_tokens: 200,
      },
    });

    expect(result).toEqual({
      text: "Durable OpenAI answer",
      provider: "openai",
      model: "gpt-4o-mini",
      usage: {
        inputTokens: 8,
        outputTokens: 12,
        totalTokens: 20,
      },
    });
  });

  it("runs Gemini inference via step.ai.infer and returns normalized result", async () => {
    vi.stubEnv("GEMINI_API_KEY", "gem-test-key");
    const step = createMockStep();

    step.ai.infer.mockResolvedValueOnce({
      candidates: [
        {
          content: {
            parts: [{ text: "Durable Gemini answer" }],
          },
        },
      ],
      usageMetadata: {
        promptTokenCount: 5,
        candidatesTokenCount: 7,
        totalTokenCount: 12,
      },
    });

    const result = await executeAiInference({
      event: {
        data: {
          prompt: "Summarize this",
          provider: "gemini",
          model: "gemini-2.5-flash",
        },
      },
      step: step as unknown as Parameters<typeof executeAiInference>[0]["step"],
    });

    expect(step.ai.models.gemini).toHaveBeenCalledWith({
      model: "gemini-2.5-flash",
      apiKey: "gem-test-key",
    });
    expect(step.ai.infer).toHaveBeenCalledWith("generate-completion", {
      model: expect.objectContaining({ format: "gemini" }),
      body: {
        contents: [{ role: "user", parts: [{ text: "Summarize this" }] }],
      },
    });

    expect(result).toEqual({
      text: "Durable Gemini answer",
      provider: "gemini",
      model: "gemini-2.5-flash",
      usage: {
        inputTokens: 5,
        outputTokens: 7,
        totalTokens: 12,
      },
    });
  });

  it("rejects invalid event payloads before invoking step.ai.infer", async () => {
    const step = createMockStep();

    await expect(
      executeAiInference({
        event: { data: { prompt: "" } },
        step: step as unknown as Parameters<
          typeof executeAiInference
        >[0]["step"],
      }),
    ).rejects.toThrow();

    expect(step.ai.infer).not.toHaveBeenCalled();
  });
});

describe("sendWelcomeEmailJob", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("configures the Inngest function with expected id", () => {
    expect(sendWelcomeEmailJob.id()).toBe("send-welcome-email-job");
  });

  it("executes welcome email delivery inside a durable step.run", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_live_welcome_key");
    vi.stubEnv(
      "RESEND_FROM_EMAIL",
      "Next-Boilerplate <hello@next-boilerplate.test>",
    );
    const sendSpy = vi.spyOn(resend.emails, "send").mockResolvedValueOnce({
      data: { id: "email_inngest_1" },
      error: null,
      headers: null,
    });
    const step = createMockStep();

    const result = await executeWelcomeEmail({
      event: {
        data: {
          userId: "usr_123",
          email: "ada@example.com",
          name: "Ada Lovelace",
          locale: "pt-BR",
        },
      },
      step: step as unknown as Parameters<
        typeof executeWelcomeEmail
      >[0]["step"],
    });

    expect(step.run).toHaveBeenCalledWith(
      "send-welcome-email",
      expect.any(Function),
    );
    expect(sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "Next-Boilerplate <hello@next-boilerplate.test>",
        to: "ada@example.com",
        subject: expect.stringMatching(/boas-vindas|bem-vindo/i),
      }),
    );
    expect(result).toEqual({
      userId: "usr_123",
      delivered: true,
      mode: "resend",
      id: "email_inngest_1",
    });
  });

  it("rejects invalid app/user.welcome payloads before sending", async () => {
    const step = createMockStep();

    await expect(
      executeWelcomeEmail({
        event: {
          data: {
            userId: "",
            email: "not-an-email",
            name: "Ada",
            locale: "en",
          },
        },
        step: step as unknown as Parameters<
          typeof executeWelcomeEmail
        >[0]["step"],
      }),
    ).rejects.toThrow();

    expect(step.run).not.toHaveBeenCalled();
  });
});

describe("inngestCorrelationMiddleware & events", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parses optional correlation metadata and extracts fallback userId/locale", () => {
    const welcomeParsed = userWelcomeEventDataSchema.parse({
      userId: "usr_1",
      email: "ada@example.com",
      locale: "pt-BR",
      correlation: {
        requestId: "req_1",
        traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      },
    });
    expect(welcomeParsed.correlation).toEqual({
      requestId: "req_1",
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
    });

    const taskParsed = taskProcessEventDataSchema.parse({
      taskId: "task_1",
      correlation: { requestId: "req_2" },
    });
    expect(taskParsed.correlation).toEqual({ requestId: "req_2" });

    expect(
      extractCorrelationFromEventData({
        userId: "usr_fallback",
        locale: "en",
        correlation: {
          requestId: "req_1",
          traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
        },
      }),
    ).toEqual({
      requestId: "req_1",
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      userId: "usr_fallback",
      locale: "en",
    });
  });

  it("propagates active CorrelationContext and OTel traceId on inngest.send without overwriting explicit caller values", async () => {
    const sentPayloads: Array<{ name: string; data: Record<string, unknown> }> =
      [];
    const mockFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "[]")) as Array<{
          name: string;
          data: Record<string, unknown>;
        }>;
        sentPayloads.push(...body);
        return new Response(
          JSON.stringify({ ids: ["evt_test_1"], status: 200 }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        );
      },
    );

    const testClient = new Inngest({
      id: "test-client",
      eventKey: "test-event-key",
      isDev: false,
      fetch: mockFetch as unknown as typeof fetch,
      middleware: [inngestCorrelationMiddleware],
    });

    const spanSpy = vi.spyOn(trace, "getActiveSpan").mockReturnValue(
      trace.wrapSpanContext({
        traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
        spanId: "00f067aa0ba902b7",
        traceFlags: TraceFlags.SAMPLED,
      }),
    );

    try {
      await runWithCorrelationContext(
        {
          requestId: "req_http_1",
          userId: "usr_http_1",
          locale: "pt-BR",
          source: "api",
        },
        async () => {
          await testClient.send({
            name: "app/task.process",
            data: { taskId: "task_1" },
          });
          await testClient.send({
            name: "app/task.process",
            data: {
              taskId: "task_2",
              correlation: { requestId: "req_explicit" },
            },
          });
        },
      );

      spanSpy.mockReturnValue(undefined);
      await testClient.send({
        name: "app/task.process",
        data: { taskId: "task_3" },
      });
    } finally {
      spanSpy.mockRestore();
    }

    expect(sentPayloads[0]?.data.correlation).toEqual({
      requestId: "req_http_1",
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      userId: "usr_http_1",
      locale: "pt-BR",
    });
    expect(sentPayloads[1]?.data.correlation).toEqual({
      requestId: "req_explicit",
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      userId: "usr_http_1",
      locale: "pt-BR",
    });
    expect(sentPayloads[2]?.data.correlation).toBeUndefined();
  });
});

function createFakeTracerSpy() {
  const attributes = new Map<string, unknown>();
  const fakeSpan = {
    setAttribute: vi.fn((key: string, value: unknown) => {
      attributes.set(key, value);
    }),
    setAttributes: vi.fn(),
    addEvent: vi.fn(),
    setStatus: vi.fn(),
    updateName: vi.fn(),
    end: vi.fn(),
    isRecording: vi.fn(() => true),
    recordException: vi.fn(),
    spanContext: vi.fn(() => ({
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      spanId: "00f067aa0ba902b7",
      traceFlags: TraceFlags.SAMPLED,
    })),
    addLink: vi.fn(),
    addLinks: vi.fn(),
  } as unknown as Span;

  const startActiveSpan = vi.fn(
    async (
      _name: string,
      options: { attributes?: Record<string, unknown> },
      cb: (span: Span) => Promise<unknown>,
    ) => {
      for (const [k, v] of Object.entries(options.attributes ?? {})) {
        attributes.set(k, v);
      }
      return cb(fakeSpan);
    },
  );

  const tracerSpy = vi
    .spyOn(trace, "getTracer")
    .mockReturnValue({ startActiveSpan } as unknown as Tracer);

  return { tracerSpy, startActiveSpan, fakeSpan, attributes };
}

describe("Inngest function observability", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("binds CorrelationContext, records AI span attributes & usage logs, and never logs secrets or prompts", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-secret-openai-key");
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const { tracerSpy, startActiveSpan, attributes } = createFakeTracerSpy();

    let observedContext: CorrelationContext | undefined;
    const step = createMockStep();
    step.ai.infer.mockImplementationOnce(async () => {
      observedContext = getCorrelationContext();
      return {
        choices: [{ message: { content: "Private completion text" } }],
        usage: {
          prompt_tokens: 14,
          completion_tokens: 26,
          total_tokens: 40,
        },
      };
    });

    try {
      await executeAiInference({
        event: {
          data: {
            prompt: "Sensitive user prompt",
            systemPrompt: "Sensitive system prompt",
            provider: "openai",
            model: "gpt-4o-mini",
            userId: "usr_ai_1",
            correlation: {
              requestId: "req_ai_1",
              traceId: "11111111111111111111111111111111",
              locale: "pt-BR",
            },
          },
        },
        step: step as unknown as Parameters<
          typeof executeAiInference
        >[0]["step"],
      });
    } finally {
      tracerSpy.mockRestore();
    }

    expect(observedContext).toMatchObject({
      requestId: "req_ai_1",
      traceId: "11111111111111111111111111111111",
      userId: "usr_ai_1",
      locale: "pt-BR",
      source: "inngest",
    });

    expect(startActiveSpan).toHaveBeenCalledWith(
      "inngest.function",
      expect.any(Object),
      expect.any(Function),
    );
    expect(attributes.get("functionId")).toBe("ai-infer-job");
    expect(attributes.get("eventName")).toBe("app/ai.infer");
    expect(attributes.get("ai.provider")).toBe("openai");
    expect(attributes.get("ai.model")).toBe("gpt-4o-mini");
    expect(attributes.get("userId")).toBe("usr_ai_1");
    expect(attributes.get("usage.inputTokens")).toBe(14);
    expect(attributes.get("usage.outputTokens")).toBe(26);
    expect(attributes.get("usage.totalTokens")).toBe(40);
    expect(typeof attributes.get("durationMs")).toBe("number");

    expect(errorSpy).not.toHaveBeenCalled();
    expect(infoSpy).toHaveBeenCalledTimes(2);
    expect(infoSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        functionId: "ai-infer-job",
        eventName: "app/ai.infer",
        "ai.provider": "openai",
        "ai.model": "gpt-4o-mini",
        userId: "usr_ai_1",
        usage: { inputTokens: 14, outputTokens: 26, totalTokens: 40 },
        durationMs: expect.any(Number),
      }),
      expect.any(String),
    );

    const serializedLogs = JSON.stringify(infoSpy.mock.calls);
    const serializedAttrs = JSON.stringify(Array.from(attributes.entries()));
    for (const secret of [
      "sk-secret-openai-key",
      "Sensitive user prompt",
      "Sensitive system prompt",
      "Private completion text",
    ]) {
      expect(serializedLogs).not.toContain(secret);
      expect(serializedAttrs).not.toContain(secret);
    }
  });

  it("distinguishes NonRetriableError vs retriable errors in AI inference telemetry", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-secret-openai-key");
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});

    const stepNonRetriable = createMockStep();
    await expect(
      executeAiInference({
        event: { data: { prompt: "" } },
        step: stepNonRetriable as unknown as Parameters<
          typeof executeAiInference
        >[0]["step"],
      }),
    ).rejects.toThrow(NonRetriableError);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        functionId: "ai-infer-job",
        nonRetriable: true,
        durationMs: expect.any(Number),
      }),
      expect.stringMatching(/non-retriable/i),
    );

    errorSpy.mockClear();
    infoSpy.mockClear();

    const stepRetriable = createMockStep();
    stepRetriable.ai.infer.mockRejectedValueOnce(
      new Error("Upstream rate limit"),
    );

    await expect(
      executeAiInference({
        event: {
          data: {
            prompt: "Do not log this prompt",
            provider: "openai",
            model: "gpt-4o-mini",
            userId: "usr_retry",
          },
        },
        step: stepRetriable as unknown as Parameters<
          typeof executeAiInference
        >[0]["step"],
      }),
    ).rejects.toThrow("Upstream rate limit");

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        functionId: "ai-infer-job",
        "ai.provider": "openai",
        "ai.model": "gpt-4o-mini",
        userId: "usr_retry",
        nonRetriable: false,
        durationMs: expect.any(Number),
      }),
      expect.stringMatching(/retriable/i),
    );
    const serializedErrors = JSON.stringify(errorSpy.mock.calls);
    expect(serializedErrors).not.toContain("sk-secret-openai-key");
    expect(serializedErrors).not.toContain("Do not log this prompt");
  });

  it("instruments executeWelcomeEmail with CorrelationContext and production email masking", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RESEND_API_KEY", "re_live_welcome_key");
    vi.stubEnv(
      "RESEND_FROM_EMAIL",
      "Next-Boilerplate <hello@next-boilerplate.test>",
    );
    vi.spyOn(resend.emails, "send").mockResolvedValueOnce({
      data: { id: "email_1" },
      error: null,
      headers: null,
    });
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => {});

    let observedContext: CorrelationContext | undefined;
    const step = createMockStep();
    step.run.mockImplementationOnce(async (_id, fn) => {
      observedContext = getCorrelationContext();
      return fn();
    });

    await executeWelcomeEmail({
      event: {
        data: {
          userId: "usr_welcome_1",
          email: "ada.lovelace@example.com",
          name: "Ada Lovelace",
          locale: "pt-BR",
          correlation: {
            requestId: "req_welcome_1",
            traceId: "22222222222222222222222222222222",
          },
        },
      },
      step: step as unknown as Parameters<
        typeof executeWelcomeEmail
      >[0]["step"],
    });

    expect(observedContext).toMatchObject({
      requestId: "req_welcome_1",
      traceId: "22222222222222222222222222222222",
      userId: "usr_welcome_1",
      locale: "pt-BR",
      source: "inngest",
    });

    const serializedInfo = JSON.stringify(infoSpy.mock.calls);
    expect(serializedInfo).not.toContain("ada.lovelace@example.com");
    expect(serializedInfo).toContain("ad***@example.com");
  });

  it("instruments processTaskBackgroundJob and dailySyncScheduledJob with CorrelationContext and logs", async () => {
    expect(processTaskBackgroundJob.id()).toBe("process-task-job");
    expect(dailySyncScheduledJob.id()).toBe("daily-maintenance-job");

    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});

    let taskContext: CorrelationContext | undefined;
    const step = createMockStep();
    step.run.mockImplementationOnce(async (_id, fn) => {
      taskContext = getCorrelationContext();
      return fn();
    });

    const taskResult = await executeTaskBackgroundJob({
      event: {
        data: {
          taskId: "task_99",
          userId: "usr_task_99",
          correlation: {
            requestId: "req_task_99",
            traceId: "33333333333333333333333333333333",
          },
        },
      },
      step: step as unknown as Parameters<
        typeof executeTaskBackgroundJob
      >[0]["step"],
    });

    expect(taskResult.success).toBe(true);
    expect(taskContext).toMatchObject({
      requestId: "req_task_99",
      traceId: "33333333333333333333333333333333",
      userId: "usr_task_99",
      source: "inngest",
    });
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        functionId: "process-task-job",
        eventName: "app/task.process",
        taskId: "task_99",
        userId: "usr_task_99",
      }),
      expect.any(String),
    );

    infoSpy.mockClear();
    let cronContext: CorrelationContext | undefined;
    const cronStep = createMockStep();
    cronStep.run.mockImplementationOnce(async (_id, fn) => {
      cronContext = getCorrelationContext();
      return fn();
    });

    const cronResult = await executeDailyMaintenance({
      step: cronStep as unknown as Parameters<
        typeof executeDailyMaintenance
      >[0]["step"],
    });

    expect(cronResult.success).toBe(true);
    expect(cronContext).toMatchObject({ source: "inngest" });
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        functionId: "daily-maintenance-job",
        processedRecords: 0,
      }),
      expect.any(String),
    );
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("serves /api/inngest GET wrapped with withObservability and echoes x-request-id", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const req = new NextRequest("http://localhost:3000/api/inngest", {
      method: "GET",
      headers: { "x-request-id": "req-inngest-route-1" },
    });

    const response = await inngestGet(req, {});
    expect(response).toBeInstanceOf(Response);
    expect(response.headers.get("x-request-id")).toBe("req-inngest-route-1");
  });
});
