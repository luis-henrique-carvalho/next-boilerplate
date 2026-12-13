import { NonRetriableError, type GetStepTools } from "inngest";
import {
  AI_INFER_EVENT,
  aiInferenceEventDataSchema,
  type AiInferenceResult,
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
import { inngest } from "./client";
import {
  TASK_PROCESS_EVENT,
  USER_WELCOME_EVENT,
  taskProcessEventDataSchema,
  userWelcomeEventDataSchema,
} from "./events";

type InngestStepTools = GetStepTools<typeof inngest>;

export async function executeAiInference({
  event,
  step,
}: {
  event: { data: unknown };
  step: InngestStepTools;
}): Promise<AiInferenceResult> {
  const prepared = await step.run("validate-and-prepare", async () => {
    const parsed = aiInferenceEventDataSchema.safeParse(event.data);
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
  const parsed = userWelcomeEventDataSchema.safeParse(event.data);
  if (!parsed.success) {
    throw new NonRetriableError(
      `Invalid welcome email payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`,
    );
  }

  const delivery = await step.run("send-welcome-email", async () => {
    return sendWelcomeEmail({
      to: parsed.data.email,
      name: parsed.data.name,
      locale: parsed.data.locale,
    });
  });

  return {
    userId: parsed.data.userId,
    ...delivery,
  };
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
 * Generic event-driven BackgroundJob template (`app/task.process`) behind `/api/inngest/trigger`.
 */
export const processTaskBackgroundJob = inngest.createFunction(
  {
    id: "process-task-job",
    name: "Process Task Background Job",
    retries: 3,
  },
  { event: TASK_PROCESS_EVENT },
  async ({ event, step }) => {
    const parsed = taskProcessEventDataSchema.safeParse(event.data);
    if (!parsed.success) {
      throw new NonRetriableError(
        `Invalid task payload: ${parsed.error.issues[0]?.message ?? "validation failed"}`,
      );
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
  async ({ step }) => {
    const summary = await step.run("run-daily-maintenance", async () => {
      return {
        processedRecords: 0,
        executedAt: new Date().toISOString(),
      };
    });

    return {
      success: true,
      summary,
    };
  },
);
