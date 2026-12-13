import { NextResponse } from "next/server";
import { z } from "zod";
import { inngest } from "@/lib/inngest/client";
import { TASK_PROCESS_EVENT } from "@/lib/inngest/events";
import { getCurrentSession } from "@/lib/session.server";

const triggerInngestSchema = z.object({
  taskId: z.string().trim().min(1).max(128).optional(),
  message: z.string().trim().min(1).max(1000).optional(),
});

/**
 * Authenticated utility endpoint to enqueue an Inngest background task.
 * POST /api/inngest/trigger
 */
export async function POST(req: Request) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown = {};
  const rawText = await req.text();
  if (rawText.trim().length > 0) {
    try {
      rawBody = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 },
      );
    }
  }

  const parsed = triggerInngestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid request payload",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  try {
    const taskId = parsed.data.taskId ?? `task_${Date.now()}`;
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

    return NextResponse.json({
      success: true,
      message: "Background job enqueued successfully!",
      result,
      taskId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
