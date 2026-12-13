import type { Instrumentation } from "next";
import { getObservabilityConfig } from "@/lib/observability/observability.config";
import {
  sanitizeHeaders,
  sanitizeSensitiveText,
} from "@/lib/observability/sanitize";

function extractHeaderValue(
  value: string | string[] | undefined,
): string | undefined {
  if (typeof value === "string") {
    return value.trim() || undefined;
  }
  if (Array.isArray(value)) {
    return value[0]?.trim() || undefined;
  }
  return undefined;
}

/**
 * Registers the configured ObservabilityProvider once at Next.js server startup.
 * Keeps @vercel/otel ("otel") and @sentry/nextjs ("sentry") mutually exclusive per ADR-0001.
 */
export async function register(): Promise<void> {
  const runtime = process.env.NEXT_RUNTIME;
  if (runtime !== "nodejs" && runtime !== "edge") {
    return;
  }

  const config = getObservabilityConfig();
  if (config.provider === "otel") {
    const { registerOTel } = await import("@vercel/otel");
    registerOTel({ serviceName: config.serviceName });
    return;
  }

  if (config.provider === "sentry" && config.sentryDsn) {
    const Sentry = await import("@sentry/nextjs");
    Sentry.init({
      dsn: config.sentryDsn,
      tracesSampleRate: config.sentryTracesSampleRate,
      environment: process.env.NODE_ENV,
    });
  }
}

async function handleEdgeRequestError(
  err: unknown,
  request: Parameters<Instrumentation.onRequestError>[1],
  context: Parameters<Instrumentation.onRequestError>[2],
): Promise<void> {
  const config = getObservabilityConfig();
  if (config.provider === "sentry") {
    const Sentry = await import("@sentry/nextjs");
    Sentry.captureRequestError(
      err,
      { ...request, headers: sanitizeHeaders(request.headers) },
      context,
    );
    return;
  }

  if (config.provider === "otel") {
    const { SpanStatusCode, trace } = await import("@opentelemetry/api");
    const errorObj = err instanceof Error ? err : new Error(String(err));
    const safeMessage = sanitizeSensitiveText(errorObj.message);
    const activeSpan = trace.getActiveSpan();
    if (activeSpan) {
      activeSpan.recordException(errorObj);
      activeSpan.setStatus({
        code: SpanStatusCode.ERROR,
        message: safeMessage,
      });
    }
    console.error(
      JSON.stringify({
        level: "error",
        service: config.serviceName,
        runtime: "edge",
        source: "next-instrumentation",
        path: request.path,
        method: request.method,
        routerKind: context.routerKind,
        routePath: context.routePath,
        routeType: context.routeType,
        requestId: extractHeaderValue(request.headers["x-request-id"]),
        errorName: errorObj.name,
        errorMessage: safeMessage,
      }),
    );
  }
}

/**
 * Next.js 16 centralized server error hook capturing render, route, action, and proxy errors.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context,
) => {
  if (process.env.NEXT_RUNTIME === "edge") {
    await handleEdgeRequestError(err, request, context);
    return;
  }

  const { reportServerError } =
    await import("@/lib/observability/error-reporter.server");

  await reportServerError(err, {
    source: "next-instrumentation",
    path: request.path,
    method: request.method,
    headers: request.headers,
    routerKind: context.routerKind,
    routePath: context.routePath,
    routeType: context.routeType,
    requestId: extractHeaderValue(request.headers["x-request-id"]),
  });
};
