import "server-only";
import {
  SpanStatusCode,
  trace,
  type Attributes,
  type Span,
} from "@opentelemetry/api";
import { getObservabilityConfig } from "./observability.config";

export type SpanAttributes = Record<
  string,
  string | number | boolean | undefined
>;

function filterDefinedAttributes(
  attributes: SpanAttributes | undefined,
): Attributes {
  if (!attributes) {
    return {};
  }
  const clean: Attributes = {};
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

/**
 * Executes a function inside an OpenTelemetry active span, recording exceptions
 * and ERROR status automatically while acting as a zero-cost no-op when inactive.
 */
export async function withSpan<T>(
  name: string,
  attributes: SpanAttributes | undefined,
  fn: (span: Span) => Promise<T> | T,
): Promise<T> {
  const { serviceName } = getObservabilityConfig();
  const tracer = trace.getTracer(serviceName);
  const cleanAttributes = filterDefinedAttributes(attributes);

  return tracer.startActiveSpan(
    name,
    { attributes: cleanAttributes },
    async (span) => {
      try {
        return await fn(span);
      } catch (error) {
        const normalized =
          error instanceof Error ? error : new Error(String(error));
        span.recordException(normalized);
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: normalized.message,
        });
        throw error;
      } finally {
        span.end();
      }
    },
  );
}
