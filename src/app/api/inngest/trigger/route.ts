import { NextResponse } from "next/server";
import { z } from "zod";
import { inngest } from "@/lib/inngest/client";
import { TASK_PROCESS_EVENT } from "@/lib/inngest/events";
import { withObservability } from "@/lib/observability/api-route.server";
import { updateCorrelationContext } from "@/lib/observability/context.server";
import { logger } from "@/lib/observability/logger.server";
import { getCurrentSession } from "@/lib/auth/session.server";

const triggerInngestSchema = z.object({
  taskId: z.string().trim().min(1).max(128).optional(),
  message: z.string().trim().min(1).max(1000).optional(),
});

async function handlePost(req: Request) {
  const session = await getCurrentSession();
  if (!session) {
    logger.warn(
      { route: "/api/inngest/trigger" },
      "Rejected unauthenticated inngest trigger request",
    );
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  updateCorrelationContext({ userId: session.user.id });

  let rawBody: unknown = {};
  const rawText = await req.text();
  if (rawText.trim().length > 0) {
    try {
      rawBody = JSON.parse(rawText);
    } catch {
      logger.warn(
        { userId: session.user.id },
        "Invalid JSON payload on inngest trigger",
      );
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 },
      );
    }
  }

  const parsed = triggerInngestSchema.safeParse(rawBody);
  if (!parsed.success) {
    logger.warn(
      { userId: session.user.id, issueCount: parsed.error.issues.length },
      "Invalid Zod payload on inngest trigger",
    );
    return NextResponse.json(
      {
        error: "Invalid request payload",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const taskId = parsed.data.taskId ?? `task_${Date.now()}`;
  try {
    const result = await inngest.send({
      name: TASK_PROCESS_EVENT,
      data: {
        taskId,
        userId: session.user.id,
        message:
          parsed.data.message ?? "Background task triggered from API route",
        timestamp: new Date().toISOString(),
      },
    });

    logger.info(
      { taskId, userId: session.user.id, eventIds: result.ids },
      "Enqueued background task",
    );

    return NextResponse.json({
      success: true,
      message: "Background job enqueued successfully!",
      result,
      taskId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error(
      { err, taskId, userId: session.user.id },
      "Failed to enqueue background task",
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * Authenticated utility endpoint to enqueue an Inngest background task.
 * POST /api/inngest/trigger
 */
export const POST = withObservability(handlePost, {
  route: "/api/inngest/trigger",
  source: "inngest-trigger",
});
