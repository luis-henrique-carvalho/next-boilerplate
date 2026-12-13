import type { Span } from "@opentelemetry/api";
import { NonRetriableError, type GetStepTools } from "inngest";
import {
  AI_INFER_EVENT,
  aiInferenceEventDataSchema,
  type AiInferenceRequest,
  type AiInferenceResult,
  type AiProvider,
} from "@/lib/ai/ai.schemas";
import {
  AiConfigurationError,
  DEFAULT_ANTHROPIC_MAX_TOKENS,
  buildAnthropicBody,
  buildGeminiBody,
  buildOpenAiBody,
  normalizeAnthropicOutput,
  normalizeGeminiOutput,
  normalizeOpenAiOutput,
  resolveAiModelName,
  resolveAiProvider,
  resolveAiProviderApiKey,
} from "@/lib/ai/ai-models.server";
import { sendWelcomeEmail } from "@/lib/email/welcome.server";
import {
  getCorrelationContext,
  runWithCorrelationContext,
} from "@/lib/observability/context.server";
import { logger, maskEmail } from "@/lib/observability/logger.server";
import { withSpan } from "@/lib/observability/tracer.server";
import { inngest } from "./client";
import {
  TASK_PROCESS_EVENT,
  USER_WELCOME_EVENT,
  extractCorrelationFromEventData,
  taskProcessEventDataSchema,
  userWelcomeEventDataSchema,
} from "./events";

type InngestStepTools = GetStepTools<typeof inngest>;

interface JobTelemetry {
  span: Span;
  logMeta: Record<string, unknown>;
}

async function runWithJobObservability<T>(
  options: {
    functionId: string;
    eventName: string;
    eventData?: unknown;
  },
  fn: (telemetry: JobTelemetry) => Promise<T>,
): Promise<T> {
  const correlation = extractCorrelationFromEventData(options.eventData);
  const parent = getCorrelationContext();
  const startedAt = performance.now();
  const logMeta: Record<string, unknown> = {};

  return runWithCorrelationContext(
    {
      requestId: correlation.requestId ?? parent?.requestId,
      traceId: correlation.traceId ?? parent?.traceId,
      userId: correlation.userId ?? parent?.userId,
      locale: correlation.locale ?? parent?.locale,
      source: "inngest",
    },
    () =>
      withSpan(
        "inngest.function",
        {
          functionId: options.functionId,
          eventName: options.eventName,
          userId: correlation.userId,
        },
        async (span) => {
          logger.info(
            {
              functionId: options.functionId,
              eventName: options.eventName,
            },
            "Inngest function started",
          );
          try {
            const result = await fn({ span, logMeta });
            const durationMs = Math.round(performance.now() - startedAt);
            span.setAttribute("durationMs", durationMs);
            logger.info(
              {
                functionId: options.functionId,
                eventName: options.eventName,
                durationMs,
                ...logMeta,
              },
              "Inngest function completed",
            );
            return result;
          } catch (error) {
            const durationMs = Math.round(performance.now() - startedAt);
            const nonRetriable = error instanceof NonRetriableError;
            span.setAttribute("durationMs", durationMs);
            span.setAttribute("nonRetriable", nonRetriable);
            logger.error(
              {
                err: error,
                functionId: options.functionId,
                eventName: options.eventName,
                durationMs,
                nonRetriable,
                ...logMeta,
              },
              nonRetriable
                ? "Inngest function failed (non-retriable)"
                : "Inngest function failed (retriable)",
            );
            throw error;
          }
        },
      ),
  );
}

interface PreparedAiInference {
  request: AiInferenceRequest & { userId?: string };
  provider: AiProvider;
  model: string;
}

async function prepareAiInference(
  eventData: unknown,
  step: InngestStepTools,
): Promise<PreparedAiInference> {
  return step.run("validate-and-prepare", async () => {
    const parsed = aiInferenceEventDataSchema.safeParse(eventData);
    if (!parsed.success) {
      throw new NonRetriableError(
        `Invalid AI inference payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`,
      );
    }

    try {
      const provider = resolveAiProvider(parsed.data.provider);
      const model = resolveAiModelName(provider, parsed.data.model);
      // Verify key presence without persisting secret in step output.
      resolveAiProviderApiKey(provider);

      return {
        request: parsed.data,
        provider,
        model,
      };
    } catch (error) {
      if (error instanceof AiConfigurationError) {
        throw new NonRetriableError(error.message);
      }
      throw error;
    }
  });
}

async function invokeAiProviderStep(
  prepared: PreparedAiInference,
  step: InngestStepTools,
): Promise<AiInferenceResult> {
  const apiKey = resolveAiProviderApiKey(prepared.provider);

  if (prepared.provider === "openai") {
    const output = await step.ai.infer("generate-completion", {
      model: step.ai.models.openai({ model: prepared.model, apiKey }),
      body: buildOpenAiBody(prepared.request),
    });
    return normalizeOpenAiOutput(prepared.model, output);
  }

  if (prepared.provider === "gemini") {
    const output = await step.ai.infer("generate-completion", {
      model: step.ai.models.gemini({ model: prepared.model, apiKey }),
      body: buildGeminiBody(prepared.request),
    });
    return normalizeGeminiOutput(prepared.model, output);
  }

  const maxTokens = prepared.request.maxTokens ?? DEFAULT_ANTHROPIC_MAX_TOKENS;
  const output = await step.ai.infer("generate-completion", {
    model: step.ai.models.anthropic({
      model: prepared.model,
      apiKey,
      defaultParameters: { max_tokens: maxTokens },
    }),
    body: buildAnthropicBody(prepared.request),
  });
  return normalizeAnthropicOutput(prepared.model, output);
}

function recordAiUsageTelemetry(
  telemetry: JobTelemetry,
  result: AiInferenceResult,
): void {
  telemetry.logMeta.usage = result.usage;
  if (result.usage.inputTokens !== null) {
    telemetry.span.setAttribute("usage.inputTokens", result.usage.inputTokens);
  }
  if (result.usage.outputTokens !== null) {
    telemetry.span.setAttribute(
      "usage.outputTokens",
      result.usage.outputTokens,
    );
  }
  if (result.usage.totalTokens !== null) {
    telemetry.span.setAttribute("usage.totalTokens", result.usage.totalTokens);
  }
}

export async function executeAiInference({
  event,
  step,
}: {
  event: { data: unknown };
  step: InngestStepTools;
}): Promise<AiInferenceResult> {
  return runWithJobObservability(
    {
      functionId: "ai-infer-job",
      eventName: AI_INFER_EVENT,
      eventData: event.data,
    },
    async (telemetry) => {
      const prepared = await prepareAiInference(event.data, step);
      telemetry.logMeta["ai.provider"] = prepared.provider;
      telemetry.logMeta["ai.model"] = prepared.model;
      telemetry.span.setAttribute("ai.provider", prepared.provider);
      telemetry.span.setAttribute("ai.model", prepared.model);

      if (prepared.request.userId) {
        telemetry.logMeta.userId = prepared.request.userId;
        telemetry.span.setAttribute("userId", prepared.request.userId);
      }

      const result = await invokeAiProviderStep(prepared, step);
      recordAiUsageTelemetry(telemetry, result);
      return result;
    },
  );
}

/**
 * Durable AI inference BackgroundJob using Inngest native `step.ai.infer`.
 */
export const runAiInferenceJob = inngest.createFunction(
  {
    id: "ai-infer-job",
    name: "Run AI Inference Background Job",
    retries: 3,
  },
  { event: AI_INFER_EVENT },
  executeAiInference,
);

/**
 * Validates `app/user.welcome` payload and delivers the localized welcome email inside a durable step.
 */
export async function executeWelcomeEmail({
  event,
  step,
}: {
  event: { data: unknown };
  step: InngestStepTools;
}) {
  return runWithJobObservability(
    {
      functionId: "send-welcome-email-job",
      eventName: USER_WELCOME_EVENT,
      eventData: event.data,
    },
    async (telemetry) => {
      const parsed = userWelcomeEventDataSchema.safeParse(event.data);
      if (!parsed.success) {
        throw new NonRetriableError(
          `Invalid welcome email payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`,
        );
      }

      telemetry.logMeta.userId = parsed.data.userId;
      telemetry.logMeta.locale = parsed.data.locale;
      telemetry.logMeta.email = maskEmail(parsed.data.email);

      const delivery = await step.run("send-welcome-email", async () => {
        return sendWelcomeEmail({
          to: parsed.data.email,
          name: parsed.data.name,
          locale: parsed.data.locale,
        });
      });

      telemetry.logMeta.deliveryMode = delivery.mode;

      return {
        userId: parsed.data.userId,
        ...delivery,
      };
    },
  );
}

/**
 * Durable onboarding BackgroundJob that sends a localized welcome email after verification or OAuth sign-up.
 */
export const sendWelcomeEmailJob = inngest.createFunction(
  {
    id: "send-welcome-email-job",
    name: "Send Welcome Email Background Job",
    retries: 3,
    idempotency: "event.data.userId",
  },
  { event: USER_WELCOME_EVENT },
  executeWelcomeEmail,
);

/**
 * Validates and executes the generic `app/task.process` background job inside a durable step.
 */
export async function executeTaskBackgroundJob({
  event,
  step,
}: {
  event: { data: unknown };
  step: InngestStepTools;
}) {
  return runWithJobObservability(
    {
      functionId: "process-task-job",
      eventName: TASK_PROCESS_EVENT,
      eventData: event.data,
    },
    async (telemetry) => {
      const parsed = taskProcessEventDataSchema.safeParse(event.data);
      if (!parsed.success) {
        throw new NonRetriableError(
          `Invalid task payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`,
        );
      }

      telemetry.logMeta.taskId = parsed.data.taskId;
      if (parsed.data.userId) {
        telemetry.logMeta.userId = parsed.data.userId;
      }

      const result = await step.run("execute-background-task", async () => {
        return {
          taskId: parsed.data.taskId,
          userId: parsed.data.userId ?? null,
          status: "completed",
          completedAt: new Date().toISOString(),
        };
      });

      return {
        success: true,
        data: result,
      };
    },
  );
}

/**
 * Generic event-driven BackgroundJob template (`app/task.process`) behind `/api/inngest/trigger`.
 */
export const processTaskBackgroundJob = inngest.createFunction(
  {
    id: "process-task-job",
    name: "Process Task Background Job",
    retries: 3,
  },
  { event: TASK_PROCESS_EVENT },
  executeTaskBackgroundJob,
);

/**
 * Executes the scheduled daily maintenance cron step with structured observability.
 */
export async function executeDailyMaintenance({
  step,
}: {
  step: InngestStepTools;
}) {
  return runWithJobObservability(
    {
      functionId: "daily-maintenance-job",
      eventName: "inngest/cron.daily-maintenance",
    },
    async (telemetry) => {
      const summary = await step.run("run-daily-maintenance", async () => {
        return {
          processedRecords: 0,
          executedAt: new Date().toISOString(),
        };
      });

      telemetry.logMeta.processedRecords = summary.processedRecords;

      return {
        success: true,
        summary,
      };
    },
  );
}

/**
 * Scheduled daily maintenance cron skeleton (`0 0 * * *` UTC).
 * Extend `run-daily-maintenance` with cleanup, digest, or sync queries as domain models grow.
 */
export const dailySyncScheduledJob = inngest.createFunction(
  {
    id: "daily-maintenance-job",
    name: "Daily Maintenance Scheduled Cron Job",
  },
  { cron: "0 0 * * *" },
  executeDailyMaintenance,
);
