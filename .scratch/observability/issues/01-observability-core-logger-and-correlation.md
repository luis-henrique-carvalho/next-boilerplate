# 01: Dual-Provider Observability Core, Structured Logger, and Request Correlation

**What to build:** Establish the foundational `ObservabilityProvider` (`none | otel | sentry`, defaulting to `none`), server-only `CorrelationContext` (`AsyncLocalStorage`), structured Pino JSON logger with strict secret/PII redaction and `traceId`/`spanId` injection, `withSpan` tracing helper, unified `reportServerError` adapter, Next.js 16 server `instrumentation` (`register` + `onRequestError`), conditional `withSentryConfig` / `serverExternalPackages` build configuration, `x-request-id` header propagation in page proxy, and a `withObservability` API route wrapper.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] App, Vitest, and Next.js production build succeed with zero observability credentials configured (`OBSERVABILITY_PROVIDER=none` default)
- [x] Structured server logger outputs JSON carrying active OpenTelemetry `traceId`/`spanId` and `CorrelationContext` (`requestId`, `userId`, `locale`), stays silent by default in `NODE_ENV=test`, and redacts secrets, tokens, cookies, signatures, and production emails
- [x] Next.js 16 server `instrumentation` registers `@vercel/otel` in `otel` mode or `@sentry/nextjs` in `sentry` mode (mutually exclusive per ADR-0001) and routes unhandled `onRequestError` events (`render`, `route`, `action`, `proxy`) through `reportServerError`
- [x] `withSentryConfig` wraps Next.js config only when `OBSERVABILITY_PROVIDER=sentry`, and Pino/OTel Node dependencies are marked external for server builds
- [x] Page proxy generates or forwards `x-request-id` without breaking `next-intl` cookies or auth redirects, and `withObservability` binds `CorrelationContext` and echoes `x-request-id` for wrapped API handlers
- [x] Vitest unit tests cover provider resolution, logger redaction/context, `withSpan`, `reportServerError`, `withObservability`, and `proxy` header propagation
