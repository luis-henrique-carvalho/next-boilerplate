# Spec: Durable LLM Workflows with Inngest (`step.ai`)

Status: ready-for-agent

## Problem Statement

Modern SaaS boilerplates frequently serve AI-powered features, yet long-running LLM requests inside standard Next.js serverless routes suffer from HTTP timeouts, fragile retry logic on `429`/provider errors, and zero step-level observability. `Next-Boilerplate` already includes `inngest` (`^3.31.0` resolved to `3.54.2`) which provides native `step.ai.infer()` and `step.ai.models.*`, but no AI configuration, typed inference workflow, or authenticated trigger endpoint is implemented.

## Solution

Add a clean, generic, zero-business-logic durable AI infrastructure built exclusively on Inngest's native `step.ai.infer` and `step.ai.models` (`openai`, `gemini`, `anthropic`, etc.) — requiring zero extra AI vendor SDK packages. Provide a server-only AI provider/model registry configured via environment variables, a generic durable `BackgroundJob` (`runAiInferenceJob` on event `app/ai.infer`), and an authenticated `POST /api/ai/trigger` endpoint validated with Zod.

## User Stories

1. As a developer cloning this boilerplate, I want pre-configured environment variables (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `AI_DEFAULT_PROVIDER`, `AI_DEFAULT_MODEL`) and a typed provider adapter helper, so that I can switch LLM providers or models cleanly without rewriting workflow code.
2. As a developer building asynchronous AI features, I want a reusable Inngest function using `step.ai.infer()` with automatic retries, serverless idle-time offloading, and Inngest Dev Server prompt/token observability, so that my LLM workflows are durable out of the box.
3. As an authenticated application caller, I want a `"use server"` Server Action (`triggerAiInferenceAction` in `src/features/ai/server/ai.actions.ts`) to validate input with Zod, reject unauthenticated requests, enforce server-allowed provider/model defaults, and enqueue `app/ai.infer`, so that background AI jobs can be triggered safely from Next.js components without exposing unnecessary REST endpoints.

## Implementation Decisions

- **Zero Extra Vendor Dependencies**:
  - Use `inngest`'s built-in `step.ai.infer` and `step.ai.models.{openai, gemini, anthropic}` (already shipped in `inngest@3.54.2`). Do **not** install `@ai-sdk/*` or product-specific agent frameworks unless a future project requires real-time token streaming.
- **Provider & Model Configuration (`src/lib/ai/`)**:
  - `ai.schemas.ts`: Zod schemas for generic inference requests (`prompt`, optional `systemPrompt`, optional `provider`: `"openai" | "gemini" | "anthropic"`, optional `model`, `maxTokens`, `temperature` bounded safely, and optional `metadata` record) without product-specific fields.
  - `ai-models.server.ts` (`import "server-only"`): resolves API keys (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`) and default provider/model (`AI_DEFAULT_PROVIDER`, `AI_DEFAULT_MODEL`) from environment variables, builds the matching `step.ai.models.*` adapter (`openai`, `gemini`, `anthropic`), and fails fast with a clear configuration error when the selected provider's API key is missing.
- **Durable Inngest AI Function (`src/lib/inngest/functions.ts`)**:
  - Export and register `runAiInferenceJob` in `src/app/api/inngest/route.ts` listening to event `"app/ai.infer"` (`retries: 3`).
  - Step 1 (`validate-and-prepare`): validate payload via `ai.schemas.ts` and resolve target provider/model configuration.
  - Step 2 (`ai-infer`): invoke `step.ai.infer("generate-completion", { model, body })` using provider-appropriate request shape (messages/contents) and extract normalized `{ text, provider, model, usage }` output.
  - Keep purely generic: return the normalized inference result from the Inngest run (projects can extend with their own persistence step when adding domain tables).
- **Server Action Boundary (`src/features/ai/server/ai.actions.ts` & `ai.server.ts`)**:
  - `ai.server.ts` (`import "server-only"`): validates payload via `ai.schemas.ts`, verifies the target provider API key is configured, and calls `inngest.send({ name: "app/ai.infer", data: { ...payload, userId } })`.
  - `ai.actions.ts` (`"use server"`): requires valid Better Auth session via `getServerSession()`, delegates to `ai.server.ts`, and returns `{ eventIds }` (keeping `src/app/api/inngest/route.ts` as the only Inngest API route per `docs/agents/architecture.md`).
- **Environment Documentation (`.env.example`)**:
  - Document `AI_DEFAULT_PROVIDER`, `AI_DEFAULT_MODEL`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, and `ANTHROPIC_API_KEY` (all optional so the app boots and runs tests without AI keys).

## Testing Decisions

- **Unit (`Vitest` `node`)**: Test `ai.schemas.ts` validation bounds (empty prompt rejected, invalid provider rejected, temperature/token limits enforced) and `ai-models.server.ts` provider resolution, default fallbacks, and missing-API-key error handling.
- **Inngest Step Execution (`Vitest` `node`)**: Test `runAiInferenceJob` handler behavior with mocked `step.ai.infer` and `step.run` tools verifying normalized output across OpenAI and Gemini configurations.
- **Server Action Boundary (`Vitest` `node`)**: Test `triggerAiInferenceAction` rejects unauthenticated callers, rejects malformed input, fails cleanly when provider key is missing, and enqueues `"app/ai.infer"` with `userId` when authenticated and configured (mocking `inngest.send`).

## Out of Scope

- Real-time SSE / WebSocket token streaming chat UI (`/api/ai/chat`, `useChat`).
- Vector databases (`pgvector`), embeddings pipelines, document chunking, or RAG workflows.
- Product-specific prompt templates, AI credit accounting, or custom UI pages.
