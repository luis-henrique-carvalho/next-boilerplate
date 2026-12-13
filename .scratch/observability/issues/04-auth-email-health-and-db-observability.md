# 04: Auth, Transactional Email, Health, and Database Observability Instrumentation

**What to build:** Migrate all Better Auth and email `console.info`/`console.warn` calls to the structured logger (preserving local dev email preview safely while redacting verification/reset URLs and masking emails in production), instrument `runBeforeUserDeleteCleanup` hooks, wrap `/api/auth/[...better-auth]`, `/api/health`, and `/api/emails/send` with `withObservability`, log silent health/database failures, and attach a safe Drizzle debug query logger.

**Blocked by:** 01: Dual-Provider Observability Core, Structured Logger, and Request Correlation

**Status:** done

- [x] Better Auth welcome-job warning, auth email fallback, and transactional email fallback use the structured logger with strict production redaction of `Verification` URLs and masked emails
- [x] `auth.server.test.ts` and `welcome.test.ts` are updated to verify email fallback and warning behavior through the structured logger seam without breaking integration assertions
- [x] `runBeforeUserDeleteCleanup` wraps pre-delete hooks in a traced span recording hook execution and failure cause
- [x] `/api/health` and `/api/emails/send` use `withObservability`, log degraded PostgreSQL/S3 checks or Resend failures structurally, and preserve existing HTTP status codes and JSON contracts
- [x] Drizzle client attaches a safe logger emitting query SQL only when debug logging is active (never logging query parameter values in production)
