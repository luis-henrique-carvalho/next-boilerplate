import { z } from "zod";

export const USER_WELCOME_EVENT = "app/user.welcome" as const;
export const TASK_PROCESS_EVENT = "app/task.process" as const;

export const correlationMetadataSchema = z.object({
  requestId: z.string().trim().min(1).optional(),
  traceId: z.string().trim().min(1).optional(),
  userId: z.string().trim().min(1).optional(),
  locale: z.string().trim().min(1).optional(),
});

export type CorrelationMetadata = z.infer<typeof correlationMetadataSchema>;

export const userWelcomeEventDataSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email(),
  name: z.string().trim().default(""),
  locale: z.string().trim().min(1).default("en"),
  correlation: correlationMetadataSchema.optional(),
});

export type UserWelcomeEventData = z.infer<typeof userWelcomeEventDataSchema>;

export const taskProcessEventDataSchema = z.object({
  taskId: z.string().trim().min(1),
  userId: z.string().trim().min(1).optional(),
  message: z.string().trim().optional(),
  timestamp: z.string().trim().optional(),
  correlation: correlationMetadataSchema.optional(),
});

export type TaskProcessEventData = z.infer<typeof taskProcessEventDataSchema>;

function readNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Extracts normalized correlation metadata from an Inngest event data object,
 * falling back to top-level `userId` and `locale` when present.
 */
export function extractCorrelationFromEventData(
  data: unknown,
): CorrelationMetadata {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return {};
  }

  const record = data as Record<string, unknown>;
  const parsedCorrelation = correlationMetadataSchema.safeParse(
    record.correlation,
  );
  const base = parsedCorrelation.success ? parsedCorrelation.data : {};

  const requestId = base.requestId;
  const traceId = base.traceId;
  const userId = base.userId ?? readNonEmptyString(record.userId);
  const locale = base.locale ?? readNonEmptyString(record.locale);

  return {
    ...(requestId ? { requestId } : {}),
    ...(traceId ? { traceId } : {}),
    ...(userId ? { userId } : {}),
    ...(locale ? { locale } : {}),
  };
}
