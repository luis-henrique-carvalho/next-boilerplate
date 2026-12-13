# 06: Inngest BackgroundJob and AI Inference Correlation & Telemetry

**What to build:** Propagate `CorrelationContext` (`requestId`, `traceId`) from HTTP and Server Action triggers (`/api/inngest/trigger`, `triggerAiInferenceAction`, Better Auth welcome enqueue) into Inngest `BackgroundJob` executions, and instrument `runAiInferenceJob`, `sendWelcomeEmailJob`, `processTaskBackgroundJob`, and `dailySyncScheduledJob` with spans and structured logs capturing AI `provider`, `model`, token `usage`, and `durationMs` while guaranteeing zero `apiKey` or prompt/response leakage.

**Blocked by:** 01: Dual-Provider Observability Core, Structured Logger, and Request Correlation

**Status:** done

- [x] Inngest event schemas and client middleware/enqueue helpers propagate optional `CorrelationContext` (`requestId`, `traceId`) from callers into `/api/inngest` job executions
- [x] `executeAiInference` records active span attributes and structured logs for `ai.provider`, `ai.model`, token `usage`, `durationMs`, and `NonRetriableError` vs retriable errors, never logging `apiKey`, `prompt`, `systemPrompt`, or model completion text
- [x] Welcome email, generic task, and daily maintenance cron `BackgroundJob` functions bind `CorrelationContext` and emit structured start/completion/failure logs
- [x] Vitest tests (`functions.test.ts`, `ai.actions.test.ts`, and `inngest/trigger/route.test.ts`) verify `CorrelationContext` propagation and AI telemetry safety
