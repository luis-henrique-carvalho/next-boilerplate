# NotebookAi

Production-ready Next.js 16 SaaS boilerplate with localized App Router (`en` / `pt-BR`), Better Auth, Drizzle ORM + PostgreSQL, Stripe subscriptions, S3-compatible object storage, Resend transactional emails, and Inngest background & AI workflows.

## Tech Stack

- **Framework:** Next.js 16 (App Router, `src/proxy.ts` routing & optimistic auth guard), React 19, TypeScript
- **Styling & UI:** Tailwind CSS v4, Shadcn UI (`@base-ui/react`), Lucide icons, `next-themes`
- **Authentication:** Better Auth (email/password, email verification, password reset, Google OAuth, session revocation)
- **Database & Migrations:** PostgreSQL 17, Drizzle ORM, `drizzle-kit`
- **Billing:** Stripe Checkout, Customer Portal, idempotent webhook handler (`stripe_webhook_event`)
- **Background Jobs & AI:** Inngest (`step.ai` multi-provider inference, durable workflows)
- **Object Storage:** S3-compatible storage (`@aws-sdk/client-s3`, VersityGW locally)
- **Email:** Resend transactional emails
- **Internationalization:** `next-intl` (`en` and `pt-BR` with `localePrefix: "always"`)
- **Testing & Quality:** Vitest (`node` + `jsdom`), Testing Library, Playwright E2E, ESLint, Prettier

## Architecture Overview

Vertical feature-slice architecture under `src/`:

```text
src/
├── app/
│   ├── robots.ts                  # Dynamic robots.txt from NEXT_PUBLIC_APP_URL
│   ├── sitemap.ts                 # Dynamic sitemap.xml for localized public routes
│   ├── global-error.tsx           # Root fallback error boundary
│   ├── global-not-found.tsx       # Root fallback 404 document
│   ├── api/                       # Route handlers (auth, stripe webhook, inngest, emails, health)
│   └── [locale]/
│       ├── error.tsx              # Localized runtime error boundary
│       ├── not-found.tsx          # Localized 404 page
│       ├── page.tsx               # Public landing page
│       ├── terms/page.tsx         # Public localized Terms of Service
│       ├── privacy/page.tsx       # Public localized Privacy Policy
│       ├── (auth)/                # Auth shell, (guest) routes, and /verify-email
│       └── (app)/                 # Protected workspace routes (/dashboard, /profile, /billing)
├── components/
│   ├── ui/                        # Shadcn UI primitives
│   └── shared/                    # Shared theme, locale switcher, error fallback, legal layout
├── db/
│   ├── index.ts                   # Drizzle client
│   └── schema.ts                  # PostgreSQL schema (user, session, account, verification, subscription, stripe_webhook_event)
├── features/<feature>/
│   ├── <feature>.schemas.ts       # Zod schemas & shared DTOs
│   ├── components/                # Client UI leaves ("use client")
│   └── server/                    # *.actions.ts, *-queries.server.ts (DAL), *.server.ts
├── i18n/                          # Routing, message catalog registry, request config
└── lib/                           # Auth, Stripe, Resend, S3 storage, Inngest, AI models, session helpers
```

Boundary rules:

- `components/` and `hooks/` never import `*.server*`, `@/db`, `drizzle-orm`, or `postgres` (enforced by ESLint).
- `(app)/layout.tsx` enforces `requireAuthenticatedSession(locale)` for all protected routes; `(auth)/(guest)/layout.tsx` enforces `redirectIfAuthenticated(locale)`.

## Quick Start

1. **Install dependencies:**

   ```bash
   pnpm install
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.example .env
   ```

   Set `BETTER_AUTH_SECRET` to a random 32+ character secret. If using the default `docker-compose.yml` S3 port, set `S3_ENDPOINT=http://localhost:9012`.

3. **Start local infrastructure (PostgreSQL, VersityGW S3, Inngest):**

   ```bash
   pnpm db:up
   ```

4. **Apply database migrations:**

   ```bash
   pnpm db:migrate
   ```

5. **Run the development server:**

   ```bash
   pnpm dev
   ```

   Open `http://localhost:3000`.

## Docker Compose Services

`docker-compose.yml` provisions three local services:

| Service                                  | Image                              | Host Ports                                                              | Notes                                                                                 |
| ---------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `postgres`                               | `postgres:17-alpine`               | `5436:5432`                                                             | Dev database (`notebookai`)                                                           |
| `s3`                                     | `ghcr.io/versity/versitygw:v1.8.0` | `9012:9000` (S3 API), `9013:9001` (WebUI)                               | Auto-creates bucket `notebookai`; default creds `s3admin` / `s3admin123`              |
| `inngest`                                | `inngest/inngest:latest`           | `8288:8288` (UI), `8289:8289` (Connect)                                 | Polls `http://host.docker.internal:3000/api/inngest`                                  |
| `otel-lgtm` _(profile: `observability`)_ | `grafana/otel-lgtm:latest`         | `3001:3000` (Grafana), `4317:4317` (OTLP gRPC), `4318:4318` (OTLP HTTP) | Optional local OTel collector; excluded from `pnpm db:up`, started with `pnpm obs:up` |

Stop services with:

```bash
pnpm db:down
```

Start and stop the optional local observability stack with:

```bash
pnpm obs:up
pnpm obs:down
```

## Environment Variables

| Variable                                | Required     | Description                                                                                                         |
| --------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`                   | Yes          | Public app origin (e.g. `http://localhost:3000`); drives `robots.txt`, `sitemap.xml`, `metadataBase`, and redirects |
| `DATABASE_URL`                          | Yes          | PostgreSQL connection string (`postgresql://postgres:postgres@localhost:5436/notebookai`)                           |
| `TEST_DATABASE_URL`                     | Tests        | Ephemeral test DB URL (`postgresql://postgres:postgres@localhost:5437/notebookai_test`)                             |
| `BETTER_AUTH_SECRET`                    | Yes          | 32+ character signing secret for Better Auth sessions                                                               |
| `BETTER_AUTH_URL`                       | Yes          | Auth base URL (`http://localhost:3000`)                                                                             |
| `GOOGLE_CLIENT_ID`                      | Optional     | Google OAuth client ID                                                                                              |
| `GOOGLE_CLIENT_SECRET`                  | Optional     | Google OAuth client secret                                                                                          |
| `STRIPE_SECRET_KEY`                     | Billing      | Stripe secret API key (`sk_test_...`)                                                                               |
| `STRIPE_WEBHOOK_SECRET`                 | Billing      | Stripe webhook signing secret (`whsec_...`)                                                                         |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`    | Billing      | Stripe publishable key (`pk_test_...`)                                                                              |
| `STRIPE_PRO_MONTHLY_PRICE_ID`           | Billing      | Stripe Price ID for the Pro monthly plan                                                                            |
| `STRIPE_PRO_ANNUAL_PRICE_ID`            | Billing      | Stripe Price ID for the Pro annual plan                                                                             |
| `STRIPE_TRIAL_DAYS`                     | Optional     | Trial period in days (defaults to configured plan catalog behavior when unset/invalid)                              |
| `RESEND_API_KEY`                        | Email        | Resend API key (`re_...`); in non-production without a key, emails log cleanly                                      |
| `RESEND_FROM_EMAIL`                     | Optional     | Sender address (e.g. `NotebookAi <onboarding@resend.dev>`)                                                          |
| `INNGEST_EVENT_KEY`                     | Prod Jobs    | Inngest event key for production                                                                                    |
| `INNGEST_SIGNING_KEY`                   | Prod Jobs    | Inngest signing key for production                                                                                  |
| `INNGEST_DEV`                           | Optional     | Set `1` to force Inngest dev mode                                                                                   |
| `INNGEST_BASE_URL`                      | Optional     | Override Inngest dev/API base URL                                                                                   |
| `S3_ENDPOINT`                           | Storage      | S3 endpoint (`http://localhost:9012` for local VersityGW)                                                           |
| `S3_REGION`                             | Storage      | S3 region (`us-east-1`)                                                                                             |
| `S3_BUCKET`                             | Storage      | S3 bucket name (`notebookai`)                                                                                       |
| `S3_ACCESS_KEY_ID`                      | Storage      | S3 access key (`s3admin`)                                                                                           |
| `S3_SECRET_ACCESS_KEY`                  | Storage      | S3 secret key (`s3admin123`)                                                                                        |
| `S3_FORCE_PATH_STYLE`                   | Storage      | Set `true` for VersityGW / MinIO path-style URLs                                                                    |
| `AI_DEFAULT_PROVIDER`                   | Optional     | Default `step.ai` provider (`openai`, `gemini`, `anthropic`)                                                        |
| `AI_DEFAULT_MODEL`                      | Optional     | Default model identifier (e.g. `gpt-4o-mini`)                                                                       |
| `OPENAI_API_KEY`                        | Optional     | OpenAI API key for `step.ai`                                                                                        |
| `GEMINI_API_KEY`                        | Optional     | Google Gemini API key for `step.ai`                                                                                 |
| `ANTHROPIC_API_KEY`                     | Optional     | Anthropic API key for `step.ai`                                                                                     |
| `OBSERVABILITY_PROVIDER`                | Optional     | Server telemetry mode: `none` (default), `otel`, or `sentry`                                                        |
| `NEXT_PUBLIC_OBSERVABILITY_PROVIDER`    | Optional     | Client telemetry mode: `none` (default), `otel`, or `sentry`                                                        |
| `LOG_LEVEL`                             | Optional     | Server Pino log level (`info` default; `silent` in `NODE_ENV=test`)                                                 |
| `SLOW_QUERY_THRESHOLD_MS`               | Optional     | Threshold in ms for logging slow Drizzle queries (default `200`)                                                    |
| `OTEL_SERVICE_NAME`                     | OTel         | OpenTelemetry service name (default `notebookai`)                                                                   |
| `OTEL_EXPORTER_OTLP_ENDPOINT`           | OTel         | OTLP HTTP/gRPC collector endpoint (e.g. `http://localhost:4318`)                                                    |
| `OTEL_EXPORTER_OTLP_HEADERS`            | OTel         | Comma-separated OTLP auth headers for production vendors                                                            |
| `SENTRY_DSN`                            | Sentry       | Server/Edge Sentry DSN                                                                                              |
| `NEXT_PUBLIC_SENTRY_DSN`                | Sentry       | Browser Sentry DSN                                                                                                  |
| `SENTRY_TRACES_SAMPLE_RATE`             | Sentry       | Server trace sample rate (`0`–`1`; defaults to `1` in dev, `0.1` in prod)                                           |
| `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` | Sentry       | Client trace sample rate (`0`–`1`; defaults to `1` in dev, `0.1` in prod)                                           |
| `SENTRY_ORG`                            | Sentry Build | Sentry organization slug for `withSentryConfig` source maps                                                         |
| `SENTRY_PROJECT`                        | Sentry Build | Sentry project slug for `withSentryConfig` source maps                                                              |
| `SENTRY_AUTH_TOKEN`                     | Sentry Build | Sentry auth token for source map uploads during `next build`                                                        |

## Database & Migrations

Versioned SQL migrations live under `drizzle/`.

- `pnpm db:generate` — Generate SQL migrations from `src/db/schema.ts`
- `pnpm db:migrate` — Apply pending migrations to `DATABASE_URL`
- `pnpm db:push` — Push schema directly during rapid prototyping
- `pnpm db:studio` — Open Drizzle Studio

## Stripe Webhooks (Local Development)

Forward Stripe events to `/api/webhooks/stripe` using the Stripe CLI:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

Copy the printed `whsec_...` secret into `STRIPE_WEBHOOK_SECRET` in `.env`. Webhook deliveries are deduplicated in the `stripe_webhook_event` table.

## Inngest & `step.ai`

Inngest functions are served at `/api/inngest` and can be triggered from authenticated server boundaries (e.g. `/api/inngest/trigger`).

- Run the Inngest Dev Server alongside `pnpm dev` via Docker (`pnpm db:up` exposes `:8288`) or directly with:

  ```bash
  pnpm inngest:dev
  ```

- `src/lib/ai/ai-models.server.ts` resolves the active `AI_DEFAULT_PROVIDER` and `AI_DEFAULT_MODEL` for `step.ai` calls. The app and test suites boot cleanly even when AI provider keys are omitted.

## Structured Observability

`NotebookAi` provides a dual-provider observability layer (`none | otel | sentry`) configured via `OBSERVABILITY_PROVIDER` and `NEXT_PUBLIC_OBSERVABILITY_PROVIDER`. `@vercel/otel` (`otel`) and `@sentry/nextjs` (`sentry`) are strictly mutually exclusive at runtime so Sentry's internal OpenTelemetry instrumentation never collides with a second OTel SDK.

### Provider Modes

1. **`none` (Zero-Config Default)**
   - Default when `OBSERVABILITY_PROVIDER` is unset or `none`.
   - The app, Vitest, and Playwright suites boot and pass with zero external telemetry credentials.
   - Server code emits structured Pino JSON logs with `requestId` correlation (`silent` by default when `NODE_ENV=test`), while span and external error-forwarding adapters act as safe no-ops.

2. **`otel` (OpenTelemetry + Local Grafana LGTM or Production OTLP)**
   - **Local verification:**
     1. Start the optional Grafana LGTM stack (`otel-lgtm` profile) without affecting `pnpm db:up`:

        ```bash
        pnpm obs:up
        ```

     2. Enable OTel in `.env`:

        ```env
        OBSERVABILITY_PROVIDER=otel
        NEXT_PUBLIC_OBSERVABILITY_PROVIDER=otel
        OTEL_SERVICE_NAME=notebookai
        OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
        ```

     3. Run `pnpm dev` and open Grafana at `http://localhost:3001` to explore traces (Tempo), logs (Loki), and metrics (Prometheus). Browser runtime/boundary errors are sent to `/api/observability/client-error` (Zod-validated and rate-limited) and recorded as structured error logs + OTel span events.
     4. Stop the local observability container with `pnpm obs:down`.

   - **Production:** Point `OTEL_EXPORTER_OTLP_ENDPOINT` (and `OTEL_EXPORTER_OTLP_HEADERS` if required by your vendor) to any OTLP-compatible backend (Grafana Cloud, Honeycomb, Datadog, etc.). `@vercel/otel` is registered once in `src/instrumentation.ts`.

3. **`sentry` (Sentry Error Tracking & Tracing)**
   - Set `OBSERVABILITY_PROVIDER=sentry`, `NEXT_PUBLIC_OBSERVABILITY_PROVIDER=sentry`, `SENTRY_DSN`, and `NEXT_PUBLIC_SENTRY_DSN` (plus optional `SENTRY_TRACES_SAMPLE_RATE` and `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`).
   - For production source map uploads via `withSentryConfig` in `next.config.ts`, provide `SENTRY_ORG`, `SENTRY_PROJECT`, and `SENTRY_AUTH_TOKEN` at build time.
   - Server/Edge errors (`onRequestError`), router transitions, and client error boundaries flow directly to Sentry.

### PII & Secret Redaction Guarantees

- **Automatic Pino Redaction:** `src/lib/observability/logger.server.ts` strips `password`, `token`, `secret`, `apiKey`, `api_key`, `accessToken`, `refreshToken`, `clientSecret`, `authorization`, `cookie`, `setCookie`, `url`, `stripe-signature`, `set-cookie`, and `x-api-key` (at top-level, wildcard nested, and request header paths), replacing values with `[REDACTED]`.
- **Production Email Masking:** `maskEmail` masks email local-parts when `NODE_ENV=production` while preserving the domain for troubleshooting.
- **No Sensitive Payloads:** Auth verification/reset token URLs, AI provider API keys, and AI prompt/response text are never logged, and slow Drizzle query logs (`SLOW_QUERY_THRESHOLD_MS`, default `200` ms) omit query parameters in production.

## Internationalization (i18n)

- Translation catalogs live in `messages/<locale>/<namespace>.json` (`en` and `pt-BR`).
- Every namespace is registered in `src/i18n/messages.ts` (`MESSAGE_NAMESPACES`).
- Client components only receive namespaces explicitly passed to `NextIntlClientProvider` via `pickMessages(...)` in the matching layout.
- `src/i18n/routing.test.ts` enforces 100% key and placeholder parity across all locales.

## Testing & Verification

Vitest and Playwright automatically manage an ephemeral `tmpfs` PostgreSQL container (`docker-compose.test.yml`, port `5437`).

- `pnpm test` — Run all Vitest unit (`node`) and UI (`jsdom`) tests
- `pnpm test:e2e` — Build and run Playwright end-to-end tests
- `./.agents/scripts/verify.sh --quick` — Shadcn compliance, `tsc --noEmit`, ESLint, and Vitest
- `./.agents/scripts/verify.sh --e2e` — Full verification pipeline including production `next build` and Playwright E2E
