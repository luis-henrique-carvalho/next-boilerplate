# Spec: Dual-Provider Structured Observability (OpenTelemetry + Sentry)

Status: ready-for-agent

## Problem Statement

Developers cloning `Next-Boilerplate` currently have no structured logging, distributed tracing, request correlation, or centralized error reporting across Next.js 16 App Router pages, API route handlers, Server Actions, database queries, external integrations (Better Auth, Stripe, Resend, S3, AI inference), or `BackgroundJob` executions. Errors in client boundaries only call `console.error`, several server `catch` blocks swallow failures silently, and switching between an open-source OTLP stack and Sentry requires ad-hoc wiring.

## Solution

Introduce a dual-provider observability layer governed by `ObservabilityProvider` (`none | otel | sentry`, defaulting to `none` for zero-config boot and tests). Provide a server-only structured Pino JSON logger with automatic `CorrelationContext` (`requestId`, `traceId`, `spanId`, `User` ID, `Locale`) and strict secret/PII redaction, unified span/error adapters, Next.js 16 server and client instrumentation entrypoints, an internal client-error ingestion endpoint for `otel` mode, instrumentation across all existing domain integrations, and an optional Docker Compose `observability` profile running Grafana LGTM locally.

## User Stories

1. As a developer cloning this boilerplate, I want the app, Vitest, and Playwright suites to boot and pass with `ObservabilityProvider` set to `none` (or unset) and zero external credentials, so that observability never blocks local setup or CI.
2. As a developer choosing an open-source stack, I want to set `ObservabilityProvider` to `otel` and spin up a local Grafana LGTM stack via an optional Docker Compose profile, so that I can inspect traces, logs, and metrics locally and export OTLP to any compatible vendor in production.
3. As a developer choosing Sentry, I want to set `ObservabilityProvider` to `sentry` with Sentry DSN/build env vars, so that server, edge, API, and client errors plus router transitions flow to Sentry without colliding with a second OpenTelemetry SDK.
4. As an engineer debugging a production incident, I want every server log line to be structured JSON carrying `requestId`, `traceId`, `spanId`, and safe `User`/`Locale` metadata, so that I can jump directly from a log entry to the corresponding distributed trace.
5. As a security-conscious maintainer, I want secrets, authorization headers, cookies, Stripe signatures, `Verification` token URLs, AI API keys, AI prompts/responses, and production `User` emails redacted or masked automatically, so that telemetry never leaks credentials or sensitive PII.
6. As a developer operating Next.js 16 App Router, I want unhandled server errors in RSC renders, Route Handlers, Server Actions, and `proxy` captured centrally via `onRequestError`, so that I do not duplicate error-reporting boilerplate across routes.
7. As a developer diagnosing browser failures, I want client-side unhandled errors, promise rejections, router navigation breadcrumbs, and error boundary captures (`error.digest`) reported via `ClientErrorReport` (to Sentry in `sentry` mode, or to a rate-limited, Zod-validated backend endpoint in `otel` mode).
8. As a developer maintaining Stripe billing, I want checkout creation, portal creation, and idempotent webhook processing traced with `eventId`, `eventType`, `duplicate`, and `Subscription` outcome metadata.
9. As a developer operating Better Auth and `StorageObject` lifecycles, I want auth email fallbacks, welcome-job enqueue failures, pre-delete cleanup hooks, S3 health/operations, and avatar streaming failures logged and traced cleanly.
10. As a developer running asynchronous `BackgroundJob` workflows in Inngest (including `step.ai.infer`), I want `CorrelationContext` propagated from the triggering request into job execution, capturing AI `provider`, `model`, token `usage`, and duration without exposing prompts or keys.
11. As a developer monitoring readiness, I want `/api/health` to log degraded PostgreSQL or S3 checks with structured error context while preserving its HTTP `200`/`503` JSON contract.

## Implementation Decisions

- **Exclusive `ObservabilityProvider` Toggle (`ADR-0001`)**:
  - Resolve server and client configuration cleanly from environment variables (`none | otel | sentry`, defaulting to `none`).
  - Keep `@vercel/otel` (`otel`) and `@sentry/nextjs` (`sentry`) mutually exclusive at runtime so Sentry's internal OpenTelemetry setup never conflicts with `@vercel/otel`.
  - Wrap Next.js build config with `withSentryConfig` conditionally only when `OBSERVABILITY_PROVIDER === "sentry"`, and configure `serverExternalPackages` for Pino/OpenTelemetry server dependencies.
- **Server `CorrelationContext`, Structured Logger & Adapters (`server-only`)**:
  - Maintain an `AsyncLocalStorage`-backed `CorrelationContext` holding `requestId`, `userId`, `locale`, and `source`.
  - Provide a Pino JSON logger (`silent` by default when `NODE_ENV === "test"` unless overridden in targeted logger tests) with a mixin injecting active OpenTelemetry `traceId`/`spanId` and `CorrelationContext` fields, plus strict `redact` paths and a production email masking helper.
  - Provide a `withSpan` tracing helper over `@opentelemetry/api` (no-op when OTel is inactive) and a unified server error reporter forwarding to OTel spans or Sentry.
  - Provide a lightweight `withObservability` wrapper for API Route Handlers to extract or generate `x-request-id`, bind `CorrelationContext`, echo `x-request-id` on the HTTP response, start a server span, and log unhandled exceptions.
  - Keep `proxy` scoped to page/i18n routes while generating/forwarding `x-request-id` on request and response headers without mutating or dropping `next-intl` cookies or redirects.
- **Next.js 16 Entrypoints & `ClientErrorReport` Boundary**:
  - Server instrumentation entrypoint exports `register` (conditional on `NEXT_RUNTIME` and `ObservabilityProvider`) and `onRequestError`.
  - Client instrumentation entrypoint initializes synchronously within the `<16ms` budget, records router transitions via `onRouterTransitionStart`, captures `window` errors/unhandled rejections, and exposes a client-safe reporter (never importing `*.server*` modules) consumed by root and localized error boundaries.
  - Client error ingestion endpoint (`POST`) validates `ClientErrorReport` payloads with strict Zod size bounds, enforces lightweight per-IP rate limiting, enriches with optional `Session` context best-effort (allowing pre-login error capture), and emits structured error logs + OTel span events returning `202 Accepted`.
- **Integration & Domain Instrumentation**:
  - Replace all remaining server `console.info`/`warn`/`error` calls (Better Auth welcome enqueue, auth verification/reset email dev fallback, transactional email dev fallback, Stripe customer/checkout/portal errors) with the structured logger, preserving local dev email preview behavior safely and updating dependent integration tests to verify via the structured logger/email seam without leaking tokens in production.
  - Instrument silent `catch` blocks in health readiness, S3 storage operations/streaming, billing actions, profile avatar actions, and webhook/API routes.
  - Propagate optional `CorrelationContext` (`requestId`, `traceId`) into Inngest `BackgroundJob` events and capture AI inference metadata (`provider`, `model`, token `usage`, `durationMs`, `NonRetriableError`) without logging `apiKey` or prompt/response text.
  - Attach a safe Drizzle query logger in the database client for debug query inspection (SQL only, parameters omitted in production) and span-level timing on DAL/service operations.
- **Local Open-Source Stack & Documentation**:
  - Add an optional `observability` Docker Compose profile running `grafana/otel-lgtm` (Grafana UI mapped to port `3001`, OTLP gRPC/HTTP on `4317`/`4318`) with convenience scripts and documented environment variables for both `otel` and `sentry` modes.

## Testing Decisions

- **Test at Seams & External Behavior**:
  - Unit tests (`Vitest` `node`) verify provider config resolution and zero-config fallbacks, Pino log serialization and strict PII/secret redaction, `AsyncLocalStorage` `CorrelationContext` propagation, `withSpan` success/error behavior, and `reportServerError` adapter routing.
  - Route Handler & Proxy integration tests (`Vitest` `node`) verify `x-request-id` header generation/preservation in `proxy` alongside existing i18n/auth redirects, `POST /api/observability/client-error` Zod validation (`400`), rate-limiting (`429`), and `202` ingestion, plus regression coverage for `/api/health`, `/api/webhooks/stripe`, `/api/emails/send`, and `/api/inngest/trigger` preserving existing response contracts.
  - Auth, Email, Billing, Storage, and Inngest integration tests verify zero regressions and updated logger assertions where tests previously spied on `console.info`/`warn`.
  - Client unit/UI tests (`Vitest` `jsdom`) verify `ClientErrorReport` sanitization, deduplication, and error boundary rendering (`GlobalError`, `LocalizedErrorFallback`).
  - End-to-end verification (`Playwright` + `verify.sh`) confirms production build and critical user journeys pass cleanly under the default `none` provider.
- **Prior Art**: Follows existing Vitest `node`/`jsdom` separation, explicit `server-only` mocks in `.test.ts` files, and `createTestDb()` integration patterns.

## Out of Scope

- Custom observability dashboard UI built inside the Next.js app (metrics/logs/traces are viewed in Grafana LGTM, an external OTLP backend, or Sentry).
- Distributed session replay or custom Web Vitals analytics product dashboards beyond Sentry's optional browser integration and router transition breadcrumbs.
- Multi-tenant per-organization observability routing or billing/metering of telemetry volume.

## Further Notes

- Architectural decision recorded in `docs/adr/0001-dual-provider-observability.md`; canonical terms (`ObservabilityProvider`, `CorrelationContext`, `ClientErrorReport`) added to `GLOSSARY.md`.
- Every `.ts` module must stay compliant with `max-lines-per-function` (`<= 80` lines), zero `any`, separate `import type`, and strict client/server boundary isolation enforced by ESLint.
