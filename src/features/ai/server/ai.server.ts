import "server-only";

import {
  AI_INFER_EVENT,
  aiInferenceRequestSchema,
  type AiInferenceRequest,
  type AiProvider,
} from "@/lib/ai/ai.schemas";
import {
  AiConfigurationError,
  resolveAiTarget,
} from "@/lib/ai/ai-models.server";
import { inngest } from "@/lib/inngest/client";
import { logger } from "@/lib/observability/logger.server";
import { withSpan } from "@/lib/observability/tracer.server";

export type EnqueueAiInferenceResult =
  | { ok: true; eventIds: string[] }
  | {
      ok: false;
      code: "VALIDATION_ERROR" | "CONFIGURATION_ERROR";
      error: string;
    };

type ResolvedTargetOutcome =
  | { ok: true; provider: AiProvider; model: string }
  | { ok: false; result: EnqueueAiInferenceResult };

function resolveTargetSafely(
  request: AiInferenceRequest,
  userId: string,
): ResolvedTargetOutcome {
  try {
    const resolved = resolveAiTarget({
      provider: request.provider,
      model: request.model,
    });
    return { ok: true, provider: resolved.provider, model: resolved.model };
  } catch (error) {
    if (error instanceof AiConfigurationError) {
      logger.warn(
        {
          userId,
          code: "CONFIGURATION_ERROR",
          provider: request.provider,
          model: request.model,
          reason: error.message,
        },
        "AI inference provider configuration error",
      );
      return {
        ok: false,
        result: {
          ok: false,
          code: "CONFIGURATION_ERROR",
          error: error.message,
        },
      };
    }
    logger.error(
      {
        err: error,
        userId,
        provider: request.provider,
        model: request.model,
      },
      "Unexpected error resolving AI target",
    );
    throw error;
  }
}

/**
 * Validates an AI inference request, verifies provider configuration,
 * and enqueues the durable `app/ai.infer` background job for the caller.
 */
export async function enqueueAiInference(
  input: unknown,
  userId: string,
): Promise<EnqueueAiInferenceResult> {
  const parsed = aiInferenceRequestSchema.safeParse(input);
  if (!parsed.success) {
    const message =
      parsed.error.issues[0]?.message ?? "Invalid AI inference request.";
    logger.warn(
      {
        userId,
        code: "VALIDATION_ERROR",
        issueCount: parsed.error.issues.length,
        reason: message,
      },
      "AI inference request failed validation",
    );
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: message,
    };
  }

  const target = resolveTargetSafely(parsed.data, userId);
  if (!target.ok) {
    return target.result;
  }

  try {
    const response = await withSpan(
      "ai.enqueue",
      {
        "ai.provider": target.provider,
        "ai.model": target.model,
        userId,
      },
      () =>
        inngest.send({
          name: AI_INFER_EVENT,
          data: {
            ...parsed.data,
            userId,
          },
        }),
    );

    logger.info(
      {
        eventIds: response.ids,
        provider: target.provider,
        model: target.model,
        userId,
      },
      "Enqueued AI inference background job",
    );

    return {
      ok: true,
      eventIds: response.ids,
    };
  } catch (error) {
    logger.error(
      {
        err: error,
        provider: target.provider,
        model: target.model,
        userId,
      },
      "Failed to enqueue AI inference background job",
    );
    throw error;
  }
}
