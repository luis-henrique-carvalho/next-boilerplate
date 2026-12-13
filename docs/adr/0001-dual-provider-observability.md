# 0001: Dual-Provider Observability via Exclusive Mode Selection

Next-Boilerplate ships as a boilerplate and needs production-grade structured logging, distributed tracing, and error reporting supporting both open-source stacks (OpenTelemetry + Pino + Grafana LGTM) and Sentry without requiring credentials to boot or run tests. We chose an exclusive `OBSERVABILITY_PROVIDER` mode (`none | otel | sentry`, defaulting to `none`) paired with a conditional `withSentryConfig` build wrapper and a dedicated `withObservability` API route wrapper alongside Next.js 16 `proxy.ts`.

## Considered Options

- **Simultaneous `@vercel/otel` + `@sentry/nextjs` initialization**: Rejected because `@sentry/nextjs` v8+ registers its own global OpenTelemetry `TracerProvider` and `ContextManager`, causing provider registration conflicts, duplicated spans, and conflicting context propagation when initialized alongside `@vercel/otel`.
- **Expanding `proxy.ts` matcher to intercept `/api/*`**: Rejected because `proxy.ts` runs `next-intl` locale routing on matched paths and executes separately from render/API execution contexts; wrapping `/api/*` handlers explicitly avoids mixing i18n redirects with webhook/auth endpoints while still propagating `x-request-id`.
- **Exclusive `OBSERVABILITY_PROVIDER` (`none | otel | sentry`)**: Selected so each telemetry provider owns the OpenTelemetry lifecycle cleanly when enabled, while `none` keeps local development and Vitest/Playwright suites free of network calls, collector dependencies, or Sentry build plugin overhead.

## Consequences

- Switching between OpenTelemetry and Sentry requires updating environment variables (`OBSERVABILITY_PROVIDER` and `NEXT_PUBLIC_OBSERVABILITY_PROVIDER`) rather than running both SDKs simultaneously.
- `next.config.ts` applies `withSentryConfig` only when `OBSERVABILITY_PROVIDER === "sentry"`, keeping `next build` fast in `none` and `otel` modes.
- Structured JSON logging via Pino (`server-only`) remains active across server modules regardless of provider, attaching active OpenTelemetry `traceId`/`spanId` and `CorrelationContext` when available and staying silent by default under `NODE_ENV=test`.
