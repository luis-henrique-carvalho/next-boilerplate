import "server-only";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { logger } from "./logger.server";
import { getObservabilityConfig } from "./observability.config";

const SENSITIVE_HEADER_KEYS = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "stripe-signature",
  "x-api-key",
]);

export interface ServerErrorMetadata {
  source?: string;
  route?: string;
  routePath?: string;
  routeType?: string;
  routerKind?: string;
  method?: string;
  path?: string;
  headers?: Record<string, string | string[] | undefined>;
  digest?: string;
  userId?: string;
  requestId?: string;
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
}

function normalizeError(error: unknown): {
  err: Error;
  digest: string | undefined;
} {
  const err = error instanceof Error ? error : new Error(String(error));
  const digest =
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof error.digest === "string"
      ? error.digest
      : undefined;
  return { err, digest };
}

function sanitizeHeaders(
  headers: Record<string, string | string[] | undefined> | undefined,
): Record<string, string | string[] | undefined> {
  if (!headers) {
    return {};
  }
  const safe: Record<string, string | string[] | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!SENSITIVE_HEADER_KEYS.has(key.toLowerCase())) {
      safe[key] = value;
    }
  }
  return safe;
}

async function forwardToSentry(
  originalError: unknown,
  metadata: ServerErrorMetadata,
  digest: string | undefined,
): Promise<void> {
  const Sentry = await import("@sentry/nextjs");
  if (metadata.routeType && metadata.path && metadata.method) {
    Sentry.captureRequestError(
      originalError,
      {
        path: metadata.path,
        method: metadata.method,
        headers: sanitizeHeaders(metadata.headers),
      },
      {
        routerKind: metadata.routerKind ?? "App Router",
        routePath: metadata.routePath ?? metadata.path,
        routeType: metadata.routeType,
      },
    );
    return;
  }

  Sentry.captureException(originalError, {
    tags: metadata.tags,
    extra: {
      source: metadata.source,
      route: metadata.route,
      digest: metadata.digest ?? digest,
      requestId: metadata.requestId,
      userId: metadata.userId,
      ...metadata.extra,
    },
  });
}

/**
 * Reports an unexpected server error to structured logs, any active OpenTelemetry span,
 * and Sentry when OBSERVABILITY_PROVIDER=sentry. Never throws.
 */
export async function reportServerError(
  error: unknown,
  metadata: ServerErrorMetadata = {},
): Promise<void> {
  try {
    const { err, digest } = normalizeError(error);
    const resolvedDigest = metadata.digest ?? digest;

    logger.error(
      {
        err,
        digest: resolvedDigest,
        source: metadata.source,
        route: metadata.route,
        routePath: metadata.routePath,
        routeType: metadata.routeType,
        method: metadata.method,
        path: metadata.path,
        requestId: metadata.requestId,
        userId: metadata.userId,
        tags: metadata.tags,
      },
      "Server error captured",
    );

    const activeSpan = trace.getActiveSpan();
    if (activeSpan) {
      activeSpan.recordException(err);
      activeSpan.setStatus({
        code: SpanStatusCode.ERROR,
        message: err.message,
      });
    }

    if (getObservabilityConfig().provider === "sentry") {
      await forwardToSentry(error, metadata, resolvedDigest);
    }
  } catch {
    // Error reporting must never mask or replace the original application failure.
  }
}
