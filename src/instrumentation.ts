import type { Instrumentation } from "next";
import { getObservabilityConfig } from "@/lib/observability/observability.config";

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

/**
 * Next.js 16 centralized server error hook capturing render, route, action, and proxy errors.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context,
) => {
  if (process.env.NEXT_RUNTIME === "edge") {
    const config = getObservabilityConfig();
    if (config.provider === "sentry") {
      const Sentry = await import("@sentry/nextjs");
      Sentry.captureRequestError(err, request, context);
    }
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
