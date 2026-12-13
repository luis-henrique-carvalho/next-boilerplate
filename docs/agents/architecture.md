# Next.js 16 Feature Architecture & Boundaries

Vertical feature-slice architecture with Next.js 16 App Router, RSC, Data Access Layer (DAL), Server Actions, and Drizzle ORM.

## 1. Folder Structure (`src/`)

- **`src/app/`**: Server Component route layer (`[locale]/` with Route Groups `(auth)/(guest)`, `(auth)`, `(app)`), `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, and `api/` (webhooks/external callbacks only: `auth`, `stripe`, `inngest`, `emails`). Route `page.tsx` files are the Server Components directly composing `@/components/ui/*` and `src/features/<feature>/components/*` (do **not** add an intermediate `views/` layer). Wrap slow sub-trees in `<Suspense>`.
- **Route Group Auth Boundaries**:
  - **`src/proxy.ts`**: *(Next.js 16 replacement for `middleware.ts`)* i18n routing + lightweight optimistic cookie redirect on protected routes only — never the sole authorization check, and never redirects guest-only routes purely on cookie presence (to avoid stale-cookie loops).
  - **`(app)/layout.tsx`**: enforces `requireAuthenticatedSession(locale)` once for all private app routes.
  - **`(auth)/(guest)/layout.tsx`**: enforces `redirectIfAuthenticated(locale)` once for guest-only auth routes (`sign-in`, `sign-up`, `forgot-password`, `reset-password`), leaving hybrid auth pages such as `/verify-email` directly under `(auth)/`.
- **`src/features/<feature>/`**: vertical business modules:
  - `<feature>.schemas.ts`: Zod schemas and shared DTO types (client/server).
  - `components/`: Client Components (`"use client"`) only for interactive leaves, composed with `@/components/ui/*` (`shadcn`).
  - `hooks/`: *(optional)* client-only hooks reusable within the feature (prefer `useActionState`/`useTransition` directly for simple Server Action mutations).
  - `server/`: all feature-specific server logic:
    - `<feature>.actions.ts`: `"use server"` adapter (when Server Actions are needed) — checks session, validates input with Zod, delegates to `<feature>.server.ts`, and triggers `revalidatePath` / `updateTag` / `redirect`. (Do **not** add `import "server-only"` here so Client Components can import actions.)
    - `<feature>-queries.server.ts`: feature DAL for RSC reads — `import "server-only"`, checks authorization inside each query, wraps shared reads in `React.cache()`, and returns minimal safe DTOs.
    - `<feature>.server.ts`: deep domain module — `import "server-only"`, business rules and Drizzle transactions without `next/headers`/`next/cache` coupling so Vitest can test it directly.
    - `<feature>.server.test.ts`: integration tests against `postgres-test` (`createTestDb()`).
- **`src/db/`**, **`src/lib/`**, **`src/components/{ui,shared}/`**, **`src/hooks/`**: shared Drizzle schema/client, cross-cutting SDK & global session helpers (`src/lib/auth/session.server.ts` + `src/lib/auth/session.types.ts`), UI primitives, and global hooks.

## 2. Boundary Rules

1. **Client/UI isolation (enforced by ESLint)**: `components/` and `hooks/` may import `<feature>.schemas.ts` and `<feature>.actions.ts`, and must **never** import `*.server*`, `@/db`, `drizzle-orm`, or `postgres`.
2. **DAL authorization**: every query in `*-queries.server.ts` and every action in `*.actions.ts` enforces session/role checks on the server.
3. **Ephemeral Postgres for tests**: `docker-compose.yml` runs dev Postgres (`5436`); `docker-compose.test.yml` runs ephemeral RAM `tmpfs` Postgres (`5437`), started and torn down automatically by Vitest and Playwright (`e2e/<feature>.spec.ts`).

## 3. i18n Messages

- Catalogs live in `messages/<locale>/<namespace>.json` (one file per feature namespace: `common`, `landing`, `auth`, `dashboard`, ...), where each file's content is the inner object of the matching namespace (`Auth`, `Common`, ...).
- Register every new namespace in `src/i18n/messages.ts` (`MESSAGE_NAMESPACES`) and create the file in **every** locale folder; `src/i18n/routing.test.ts` fails if folders or keys diverge between `en` and `pt-BR`.
- `src/i18n/request.ts` loads all namespaces for Server Components (`getTranslations`). Client Components only receive what their route-group layout passes to `NextIntlClientProvider` via `pickMessages(...)` (root: `Common`; `(auth)`: `Common` + `Auth`; `(app)`: `Common` + `Dashboard` + `Auth`). A Client Component using a new namespace requires adding it to the matching layout.

