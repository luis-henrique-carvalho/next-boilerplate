import type * as SentryBrowser from "@sentry/nextjs";
import {
  CLIENT_ERROR_LIMITS,
  type ClientErrorBreadcrumb,
  type ClientErrorReport,
  type ClientErrorScope,
  type ClientNavigationType,
  sanitizeClientErrorText,
  sanitizeRoute,
} from "./client-error.schemas";
import {
  getPublicObservabilityConfig,
  type ObservabilityPublicConfig,
} from "./observability.config";

const CLIENT_ERROR_ENDPOINT = "/api/observability/client-error";
const DEDUP_WINDOW_MS = 5_000;
const MAX_DEDUP_ENTRIES = 50;

export interface ReportClientErrorOptions {
  scope?: ClientErrorScope;
  digest?: string;
  route?: string;
  now?: number;
}

const navigationBreadcrumbs: ClientErrorBreadcrumb[] = [];
const recentErrorTimestamps = new Map<string, number>();

let sentryModulePromise: Promise<typeof SentryBrowser> | null = null;
let sentryInitPromise: Promise<void> | null = null;
let sentryInitialized = false;
let windowErrorListener: ((event: ErrorEvent) => void) | null = null;
let unhandledRejectionListener:
  ((event: PromiseRejectionEvent) => void) | null = null;

function isSentryEnabled(
  config: ObservabilityPublicConfig = getPublicObservabilityConfig(),
): config is ObservabilityPublicConfig & { sentryDsn: string } {
  return config.provider === "sentry" && Boolean(config.sentryDsn);
}

function loadSentryBrowser(): Promise<typeof SentryBrowser> {
  if (!sentryModulePromise) {
    sentryModulePromise = import("@sentry/nextjs").catch((error: unknown) => {
      sentryModulePromise = null;
      throw error;
    });
  }
  return sentryModulePromise;
}

function ensureSentryInitialized(config: ObservabilityPublicConfig): void {
  if (!isSentryEnabled(config) || sentryInitialized || sentryInitPromise) {
    return;
  }

  sentryInitPromise = loadSentryBrowser()
    .then((sentry) => {
      if (!sentryInitialized) {
        sentry.init({
          dsn: config.sentryDsn,
          tracesSampleRate: config.sentryTracesSampleRate,
        });
        sentryInitialized = true;
      }
    })
    .catch(() => {
      sentryInitPromise = null;
    });
}

function withSentryBrowser(
  config: ObservabilityPublicConfig,
  callback: (sentry: typeof SentryBrowser) => void,
): void {
  if (!isSentryEnabled(config)) {
    return;
  }

  const initWait = sentryInitPromise ?? Promise.resolve();
  void initWait
    .then(() => loadSentryBrowser())
    .then((sentry) => {
      callback(sentry);
    })
    .catch(() => {
      // Lazy Sentry loading or forwarding must never throw in client paths.
    });
}

function parseNavigationType(
  navigationType: string | undefined,
): ClientNavigationType | undefined {
  if (
    navigationType === "push" ||
    navigationType === "replace" ||
    navigationType === "traverse"
  ) {
    return navigationType;
  }
  return undefined;
}

function extractErrorDetails(error: unknown): {
  name: string;
  message: string;
  stack: string | undefined;
  digest: string | undefined;
} {
  if (error instanceof Error) {
    const rawDigest =
      "digest" in error && typeof error.digest === "string"
        ? error.digest
        : undefined;
    return {
      name: error.name || "Error",
      message: error.message || "Unknown client error",
      stack: error.stack,
      digest: rawDigest,
    };
  }

  if (typeof error === "string") {
    return {
      name: "Error",
      message: error || "Unknown client error",
      stack: undefined,
      digest: undefined,
    };
  }

  return {
    name: "Error",
    message: "Unknown client error",
    stack: undefined,
    digest: undefined,
  };
}

function resolveCurrentRoute(explicitRoute: string | undefined): string {
  if (explicitRoute) {
    return sanitizeRoute(explicitRoute);
  }
  if (typeof window !== "undefined" && window.location?.pathname) {
    return sanitizeRoute(window.location.pathname);
  }
  return "/";
}

function isDuplicateError(report: ClientErrorReport, now: number): boolean {
  const key = `${report.scope}:${report.name}:${report.message}:${report.digest ?? ""}:${report.route ?? ""}`;
  const lastSeen = recentErrorTimestamps.get(key);
  if (lastSeen !== undefined && now - lastSeen < DEDUP_WINDOW_MS) {
    return true;
  }

  if (recentErrorTimestamps.size >= MAX_DEDUP_ENTRIES) {
    for (const [entryKey, timestamp] of recentErrorTimestamps.entries()) {
      if (now - timestamp >= DEDUP_WINDOW_MS) {
        recentErrorTimestamps.delete(entryKey);
      }
    }
    if (recentErrorTimestamps.size >= MAX_DEDUP_ENTRIES) {
      const oldestKey = recentErrorTimestamps.keys().next().value;
      if (oldestKey !== undefined) {
        recentErrorTimestamps.delete(oldestKey);
      }
    }
  }

  recentErrorTimestamps.set(key, now);
  return false;
}

function sendOtelBeacon(report: ClientErrorReport): void {
  const payload = JSON.stringify(report);

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.sendBeacon === "function"
  ) {
    try {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon(CLIENT_ERROR_ENDPOINT, blob)) {
        return;
      }
    } catch {
      // Fall back to keepalive fetch when sendBeacon throws or rejects.
    }
  }

  if (typeof fetch === "function") {
    void fetch(CLIENT_ERROR_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  }
}

/**
 * Builds a sanitized, size-bounded ClientErrorReport from an unknown client failure.
 */
export function buildClientErrorReport(
  error: unknown,
  options: ReportClientErrorOptions = {},
): ClientErrorReport {
  const now = options.now ?? Date.now();
  const details = extractErrorDetails(error);
  const rawDigest = options.digest ?? details.digest;

  const name =
    sanitizeClientErrorText(
      details.name.trim(),
      CLIENT_ERROR_LIMITS.maxNameLength,
    ) || "Error";
  const message =
    sanitizeClientErrorText(
      details.message.trim(),
      CLIENT_ERROR_LIMITS.maxMessageLength,
    ) || "Unknown client error";
  const stack = details.stack
    ? sanitizeClientErrorText(details.stack, CLIENT_ERROR_LIMITS.maxStackLength)
    : undefined;
  const digest = rawDigest?.trim()
    ? sanitizeClientErrorText(
        rawDigest.trim(),
        CLIENT_ERROR_LIMITS.maxDigestLength,
      )
    : undefined;

  return {
    name,
    message,
    ...(stack ? { stack } : {}),
    ...(digest ? { digest } : {}),
    route: resolveCurrentRoute(options.route),
    scope: options.scope ?? "runtime",
    timestamp: now,
    breadcrumbs: [...navigationBreadcrumbs],
  };
}

/**
 * Records a bounded navigation breadcrumb (max 10) after stripping query strings and hashes.
 */
export function recordNavigationBreadcrumb(
  url: string,
  navigationType?: string,
): void {
  try {
    const route = sanitizeRoute(url);
    const parsedNavigationType = parseNavigationType(navigationType);
    const breadcrumb: ClientErrorBreadcrumb = {
      type: "navigation",
      route,
      ...(parsedNavigationType ? { navigationType: parsedNavigationType } : {}),
      timestamp: Date.now(),
    };

    navigationBreadcrumbs.push(breadcrumb);
    if (navigationBreadcrumbs.length > CLIENT_ERROR_LIMITS.maxBreadcrumbs) {
      navigationBreadcrumbs.splice(
        0,
        navigationBreadcrumbs.length - CLIENT_ERROR_LIMITS.maxBreadcrumbs,
      );
    }

    const config = getPublicObservabilityConfig();
    withSentryBrowser(config, (sentry) => {
      sentry.addBreadcrumb({
        category: "navigation",
        message: route,
        level: "info",
        ...(parsedNavigationType
          ? { data: { navigationType: parsedNavigationType } }
          : {}),
      });
    });
  } catch {
    // Breadcrumb recording must never disrupt client navigation.
  }
}

/**
 * Returns a shallow snapshot of recorded navigation breadcrumbs.
 */
export function getNavigationBreadcrumbs(): readonly ClientErrorBreadcrumb[] {
  return [...navigationBreadcrumbs];
}

/**
 * Handles App Router navigation transitions from instrumentation-client.ts.
 */
export function handleRouterTransitionStart(
  url: string,
  navigationType: string,
): void {
  try {
    recordNavigationBreadcrumb(url, navigationType);
    const config = getPublicObservabilityConfig();
    withSentryBrowser(config, (sentry) => {
      sentry.captureRouterTransitionStart(sanitizeRoute(url), navigationType);
    });
  } catch {
    // Navigation hooks must never break client transitions.
  }
}

/**
 * Reports a client error to the active ObservabilityProvider without throwing.
 */
export function reportClientError(
  error: unknown,
  options: ReportClientErrorOptions = {},
): void {
  try {
    const now = options.now ?? Date.now();
    const report = buildClientErrorReport(error, { ...options, now });
    if (isDuplicateError(report, now)) {
      return;
    }

    const config = getPublicObservabilityConfig();
    if (isSentryEnabled(config)) {
      const exception =
        error instanceof Error ? error : new Error(report.message);
      withSentryBrowser(config, (sentry) => {
        sentry.captureException(exception, {
          tags: {
            scope: report.scope,
            ...(report.digest ? { digest: report.digest } : {}),
          },
          extra: {
            route: report.route,
            digest: report.digest,
            breadcrumbs: report.breadcrumbs,
          },
        });
      });
      return;
    }

    if (config.provider === "otel") {
      sendOtelBeacon(report);
      return;
    }

    console.error("[observability:client-error]", report);
  } catch {
    // Error reporting must never crash error boundaries or page rendering.
  }
}

/**
 * Synchronously initializes browser observability listeners and triggers lazy Sentry setup when enabled.
 */
export function initClientObservability(): void {
  try {
    const config = getPublicObservabilityConfig();
    ensureSentryInitialized(config);

    if (typeof window === "undefined") {
      return;
    }

    if (!windowErrorListener) {
      windowErrorListener = (event: ErrorEvent) => {
        const err =
          event.error ?? new Error(event.message || "Uncaught window error");
        reportClientError(err, { scope: "window" });
      };
      window.addEventListener("error", windowErrorListener);
    }

    if (!unhandledRejectionListener) {
      unhandledRejectionListener = (event: PromiseRejectionEvent) => {
        reportClientError(event.reason, { scope: "unhandledrejection" });
      };
      window.addEventListener("unhandledrejection", unhandledRejectionListener);
    }
  } catch {
    // Client instrumentation startup must remain non-fatal.
  }
}

/**
 * Resets in-memory breadcrumbs, dedup state, Sentry loader state, and window listeners (for test isolation).
 */
export function resetClientReporterState(): void {
  navigationBreadcrumbs.length = 0;
  recentErrorTimestamps.clear();
  sentryModulePromise = null;
  sentryInitPromise = null;
  sentryInitialized = false;

  if (typeof window !== "undefined") {
    if (windowErrorListener) {
      window.removeEventListener("error", windowErrorListener);
      windowErrorListener = null;
    }
    if (unhandledRejectionListener) {
      window.removeEventListener(
        "unhandledrejection",
        unhandledRejectionListener,
      );
      unhandledRejectionListener = null;
    }
  }
}
