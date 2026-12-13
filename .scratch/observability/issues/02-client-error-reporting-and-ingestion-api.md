# 02: Client Error Reporting Boundary, Client Instrumentation, and Ingestion Endpoint

**What to build:** Enable end-to-end `ClientErrorReport` capture across browser runtime errors, unhandled promise rejections, App Router transitions, and React error boundaries (`GlobalError` and `LocalizedErrorFallback`). In `sentry` mode, initialize Sentry browser instrumentation; in `otel` mode, forward sanitized, deduplicated payloads with navigation breadcrumbs to a rate-limited, Zod-validated `POST /api/observability/client-error` endpoint; in `none` mode, fall back cleanly to local browser console reporting without network calls.

**Blocked by:** 01: Dual-Provider Observability Core, Structured Logger, and Request Correlation

**Status:** done

- [x] Client-safe reporter module has zero `*.server*` imports and initializes synchronously under the Next.js `<16ms` client instrumentation budget while tracking App Router transitions via `onRouterTransitionStart`
- [x] `GlobalError` and `LocalizedErrorFallback` report errors (including `error.digest` and `scope`) through the client reporter instead of raw `console.error`
- [x] `POST /api/observability/client-error` validates `ClientErrorReport` bounds with Zod (`400` on invalid/oversized payloads), applies lightweight per-IP rate limiting (`429`), enriches `Session` user context best-effort without requiring login, and emits structured server logs + span events returning `202`
- [x] Vitest `node` tests verify `/api/observability/client-error` validation, rate limiting, and redaction; Vitest `jsdom` tests verify client reporter sanitization, deduplication, and error boundary rendering
