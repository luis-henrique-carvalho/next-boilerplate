"use server";

import type { AiInferenceRequest } from "@/lib/ai/ai.schemas";
import {
  getCorrelationContext,
  runWithCorrelationContext,
} from "@/lib/observability/context.server";
import { logger } from "@/lib/observability/logger.server";
import { getCurrentSession } from "@/lib/session.server";
import { enqueueAiInference } from "./ai.server";

export type TriggerAiInferenceActionResult =
  | { ok: true; eventIds: string[] }
  | {
      ok: false;
      code: "UNAUTHORIZED" | "VALIDATION_ERROR" | "CONFIGURATION_ERROR";
      error: string;
    };

/**
 * Authenticated Server Action that validates an AI inference request
 * and enqueues a durable `app/ai.infer` Inngest background job.
 */
export async function triggerAiInferenceAction(
  input: AiInferenceRequest | Record<string, unknown>,
): Promise<TriggerAiInferenceActionResult> {
  const session = await getCurrentSession();
  if (!session) {
    logger.warn(
      { action: "triggerAiInferenceAction", code: "UNAUTHORIZED" },
      "Rejected unauthenticated AI inference request",
    );
    return {
      ok: false,
      code: "UNAUTHORIZED",
      error: "Authentication is required to trigger AI inference.",
    };
  }

  const parent = getCorrelationContext();
  return runWithCorrelationContext(
    {
      requestId: parent?.requestId ?? crypto.randomUUID(),
      userId: session.user.id,
      source: parent?.source ?? "server-action",
    },
    () => enqueueAiInference(input, session.user.id),
  );
}
