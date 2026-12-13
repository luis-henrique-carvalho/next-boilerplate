# Spec: Reorganize `src/lib/` by Domain Modules

Status: ready-for-agent

## Problem Statement

`src/lib/` currently mixes domain folders (`ai/`, `email/`, `inngest/`, `observability/`, `storage/`) with 11 loose top-level files (`auth.ts`, `auth-client.ts`, `session.server.ts`, `session.server.test.ts`, `session.types.ts`, `resend.ts`, `stripe.ts`, `app-url.ts`, `highlighter.tsx`, `utils.ts`, `utils.test.ts`). Additionally, `auth.ts` imports database and server-only modules without a `*.server.ts` suffix, relying on a hardcoded ESLint exception instead of the standard `**/*.server*` boundary rule.

## Solution

Group the loose `src/lib/` modules into cohesive domain folders matching the existing layout:
- **Auth & Session (`src/lib/auth/`)**: move `auth-client`, `session.server`, `session.server.test`, `session.types`, and rename `auth.ts` to `auth.server.ts` (with `import "server-only"`) so ESLint `**/*.server*` rules protect it automatically.
- **Email (`src/lib/email/`)**: move `resend` client alongside `transport.server` and `welcome.server`.
- **Billing (`src/lib/billing/`)**: move `stripe` client into its own domain folder.
- **Shared (`src/lib/shared/`)**: move `app-url` and `highlighter`.
- **Root (`src/lib/`)**: retain only `utils.ts` (+ `utils.test.ts`) to match `shadcn` `components.json` (`"@/lib/utils"`), and keep `src/lib/observability/` unchanged.

## User Stories

1. As a developer navigating `src/lib/`, I want every domain client and helper grouped into clear subfolders (`auth/`, `billing/`, `email/`, `ai/`, `inngest/`, `storage/`, `observability/`, `shared/`), so that only `utils.ts` sits at the root.
2. As a maintainer enforcing client/server boundaries, I want the Better Auth server instance named `auth.server.ts` with `import "server-only"`, so that ESLint `no-restricted-imports` and `no-console` apply automatically without a hardcoded path exception.
3. As a developer running `npx shadcn add`, I want `utils.ts` to remain at `@/lib/utils`, so that `components.json` continues working without custom overrides.

## Implementation Decisions

- **Ticket 01 (Auth & Session)**: Move auth/session modules into `src/lib/auth/`, rename `auth.ts` to `auth.server.ts` (`import "server-only"`), update all callers, `vi.mock` paths, `docs/agents/architecture.md`, and remove the hardcoded `src/lib/auth.ts` entry from `eslint.config.mjs`.
- **Ticket 02 (Email, Billing, Shared)**: Move `resend` into `src/lib/email/`, `stripe` into `src/lib/billing/`, and `app-url` + `highlighter` into `src/lib/shared/`, updating all callers and `vi.mock` paths.

## Testing Decisions

- Run `./.agents/scripts/verify.sh --quick` after each ticket (and `./.agents/scripts/verify.sh --e2e` before opening PR) to ensure TypeScript, ESLint, all Vitest suites (including `vi.mock` targets), Next.js production build, and Playwright E2E pass with zero broken imports.

## Out of Scope

- Splitting `src/lib/observability/` into sub-directories.
- Moving `src/lib/utils.ts` or altering `components.json`.
