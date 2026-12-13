import "server-only";
import { isSpanContextValid, trace } from "@opentelemetry/api";
import pino, { type DestinationStream, type Logger } from "pino";
import { getCorrelationContext } from "./context.server";
import { getObservabilityConfig, type LogLevel } from "./observability.config";
import { sanitizeSensitiveText } from "./sanitize";

export const REDACT_PATHS = [
  "password",
  "token",
  "secret",
  "apiKey",
  "api_key",
  "accessToken",
  "refreshToken",
  "clientSecret",
  "authorization",
  "cookie",
  "setCookie",
  "url",
  '["stripe-signature"]',
  '["set-cookie"]',
  '["x-api-key"]',
  "*.password",
  "*.token",
  "*.secret",
  "*.apiKey",
  "*.api_key",
  "*.accessToken",
  "*.refreshToken",
  "*.clientSecret",
  "*.authorization",
  "*.cookie",
  "*.setCookie",
  "*.url",
  '*.["stripe-signature"]',
  '*.["set-cookie"]',
  '*.["x-api-key"]',
  "headers.authorization",
  "headers.cookie",
  'headers["stripe-signature"]',
  'headers["set-cookie"]',
  'headers["x-api-key"]',
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["stripe-signature"]',
  'req.headers["set-cookie"]',
  'req.headers["x-api-key"]',
] as const;

export interface CreateServerLoggerOptions {
  level?: LogLevel;
  destination?: DestinationStream;
  serviceName?: string;
}

/**
 * Masks email local-parts in production logs while preserving domain for debugging.
 */
export function maskEmail(
  email: string,
  mask = process.env.NODE_ENV === "production",
): string {
  if (!mask) {
    return email;
  }
  const atIndex = email.indexOf("@");
  if (atIndex <= 0) {
    return "***";
  }
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  if (local.length <= 2) {
    return `***@${domain}`;
  }
  return `${local.slice(0, 2)}***@${domain}`;
}

function readCorrelationMixin(): Record<string, string> {
  const fields: Record<string, string> = {};
  const correlation = getCorrelationContext();
  if (correlation?.requestId) fields.requestId = correlation.requestId;
  if (correlation?.userId) fields.userId = correlation.userId;
  if (correlation?.locale) fields.locale = correlation.locale;
  if (correlation?.source) fields.source = correlation.source;

  const spanContext = trace.getActiveSpan()?.spanContext();
  if (spanContext && isSpanContextValid(spanContext)) {
    fields.traceId = spanContext.traceId;
    fields.spanId = spanContext.spanId;
  } else {
    if (correlation?.traceId) fields.traceId = correlation.traceId;
    if (correlation?.spanId) fields.spanId = correlation.spanId;
  }

  return fields;
}

function serializeSanitizedError(err: unknown): unknown {
  if (typeof err === "string") {
    return sanitizeSensitiveText(err);
  }
  const serialized = pino.stdSerializers.err(err as Error) as unknown;
  if (!serialized || typeof serialized !== "object") {
    return serialized;
  }

  const record = { ...(serialized as Record<string, unknown>) };
  if (typeof record.message === "string") {
    record.message = sanitizeSensitiveText(record.message);
  }
  if (typeof record.stack === "string") {
    record.stack = sanitizeSensitiveText(record.stack);
  }
  if (record.cause && typeof record.cause === "object") {
    record.cause = serializeSanitizedError(record.cause);
  }
  return record;
}

/**
 * Creates a Pino structured JSON logger with automatic CorrelationContext,
 * OpenTelemetry trace/span injection, and secret/PII redaction.
 */
export function createServerLogger(
  options: CreateServerLoggerOptions = {},
): Logger {
  const config = getObservabilityConfig();
  const level = options.level ?? config.logLevel;
  const serviceName = options.serviceName ?? config.serviceName;

  const pinoOptions: pino.LoggerOptions = {
    level,
    base: { service: serviceName },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label) => ({ level: label }),
    },
    serializers: {
      err: serializeSanitizedError,
    },
    redact: {
      paths: [...REDACT_PATHS],
      censor: "[REDACTED]",
    },
    mixin: readCorrelationMixin,
  };

  return options.destination
    ? pino(pinoOptions, options.destination)
    : pino(pinoOptions);
}

export const logger: Logger = createServerLogger();
