export type ObservabilityProvider = "none" | "otel" | "sentry";

export type LogLevel =
  "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";

export interface ObservabilityServerConfig {
  provider: ObservabilityProvider;
  logLevel: LogLevel;
  serviceName: string;
  sentryDsn: string | undefined;
  sentryTracesSampleRate: number;
  slowQueryThresholdMs: number;
  isTest: boolean;
  isProduction: boolean;
}

export interface ObservabilityPublicConfig {
  provider: ObservabilityProvider;
  sentryDsn: string | undefined;
  sentryTracesSampleRate: number;
}

const VALID_LOG_LEVELS: ReadonlySet<string> = new Set([
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
]);

/**
 * Resolves a raw environment value into a valid ObservabilityProvider, defaulting to "none".
 */
export function parseObservabilityProvider(
  raw: string | undefined,
): ObservabilityProvider {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "otel" || normalized === "sentry") {
    return normalized;
  }
  return "none";
}

function parseLogLevel(raw: string | undefined, isTest: boolean): LogLevel {
  const normalized = raw?.trim().toLowerCase();
  if (normalized && VALID_LOG_LEVELS.has(normalized)) {
    return normalized as LogLevel;
  }
  return isTest ? "silent" : "info";
}

function parseSampleRate(
  raw: string | undefined,
  isProduction: boolean,
): number {
  const defaultRate = isProduction ? 0.1 : 1;
  if (!raw?.trim()) {
    return defaultRate;
  }
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) {
    return defaultRate;
  }
  return Math.min(1, Math.max(0, parsed));
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw?.trim()) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

/**
 * Resolves server-side observability configuration from environment variables with zero-config defaults.
 */
export function getObservabilityConfig(
  env: Record<string, string | undefined> = process.env,
): ObservabilityServerConfig {
  const isTest = env.NODE_ENV === "test";
  const isProduction = env.NODE_ENV === "production";

  return {
    provider: parseObservabilityProvider(env.OBSERVABILITY_PROVIDER),
    logLevel: parseLogLevel(env.LOG_LEVEL, isTest),
    serviceName: env.OTEL_SERVICE_NAME?.trim() || "notebookai",
    sentryDsn:
      env.SENTRY_DSN?.trim() || env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined,
    sentryTracesSampleRate: parseSampleRate(
      env.SENTRY_TRACES_SAMPLE_RATE ??
        env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
      isProduction,
    ),
    slowQueryThresholdMs: parsePositiveInt(env.SLOW_QUERY_THRESHOLD_MS, 200),
    isTest,
    isProduction,
  };
}

/**
 * Resolves client-safe public observability configuration using NEXT_PUBLIC_* variables.
 */
export function getPublicObservabilityConfig(
  env?: Record<string, string | undefined>,
): ObservabilityPublicConfig {
  const rawProvider = env
    ? env.NEXT_PUBLIC_OBSERVABILITY_PROVIDER
    : process.env.NEXT_PUBLIC_OBSERVABILITY_PROVIDER;
  const rawDsn = env
    ? env.NEXT_PUBLIC_SENTRY_DSN
    : process.env.NEXT_PUBLIC_SENTRY_DSN;
  const rawSampleRate = env
    ? env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE
    : process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE;
  const isProduction =
    (env ? env.NODE_ENV : process.env.NODE_ENV) === "production";

  return {
    provider: parseObservabilityProvider(rawProvider),
    sentryDsn: rawDsn?.trim() || undefined,
    sentryTracesSampleRate: parseSampleRate(rawSampleRate, isProduction),
  };
}
