# Spec: Authentication (Better Auth + Google OAuth) & i18n (EN / PT-BR)

Status: ready-for-agent

## Problem Statement

Next-Boilerplate currently ships only starter landing markup and stubbed auth/database scaffolding (`users`/`posts` tables, an incomplete `betterAuth` instance without database adapter or providers, hardcoded `<html lang="en">`, and empty `(auth)` / `(app)` route groups). Users cannot sign up, sign in with email/password or Google, verify their email address, reset forgotten passwords, access a protected dashboard, or use the application in both English (`en`) and Brazilian Portuguese (`pt-BR`).

## Solution

Configure native Better Auth with PostgreSQL via Drizzle ORM, Google OAuth, mandatory email verification links, and password reset links delivered through Resend (with safe non-production console fallback when no live Resend API key is configured). Pair this with `next-intl` URL-prefixed routing (`/en/...` and `/pt-BR/...`, defaulting to `en`), a localized landing page and language switcher, official `@shadcn` `login-03` / `signup-03` auth blocks plus matching sister views (`forgot-password`, `reset-password`, `verify-email`), and an authenticated dashboard shell protected by Next.js 16 `proxy.ts` optimistic checks plus server-side DAL session enforcement.

## User Stories

1. As a visitor, I want the application to detect my preferred language (`en` or `pt-BR`) and default to English, so that I land on an understandable localized experience immediately.
2. As a visitor, I want to switch between English (`en`) and Português (Brasil) (`pt-BR`) from a language selector on landing, auth, and dashboard screens while keeping my current route, so that I can browse and authenticate in my preferred language.
3. As a new user, I want to register with my name, email, and password using a Shadcn `signup-03` form with clear client and server validation messages in my language, so that my account is created safely.
4. As a newly registered user, I want to receive a localized verification email containing Better Auth's native verification link and be required to verify my email before signing in, so that unverified addresses cannot access the app.
5. As an unverified user trying to sign in with email and password, I want to see a localized prompt explaining my email is not verified and offering a one-click resend verification link action, so that I can complete verification without getting stuck.
6. As a user, I want to sign in with Google via Better Auth's native Google OAuth provider (with automatic trusted account linking when email matches), so that I can enter the app without managing another password.
7. As a user who forgot their password, I want to request a localized password reset email via Better Auth's native `requestPasswordReset` flow and choose a new password from the reset link, so that I can recover access and revoke older sessions automatically.
8. As an authenticated user, I want to access the localized dashboard showing my session identity, verification status, language switcher, and sign-out control, while unauthenticated visitors are redirected back to sign-in, so that private routes stay protected.

## Implementation Decisions

- **Database & Schema**: Replace the starter `users`/`posts` boilerplate tables with Better Auth's canonical Drizzle PostgreSQL schema (`user`, `session`, `account`, `verification` with text IDs, unique indexes, cascade deletes, and Drizzle v1 `relations`), and update DB schema integration tests accordingly.
- **Native Better Auth Core**: Configure `betterAuth` with `drizzleAdapter`, `emailAndPassword` (`enabled: true`, `requireEmailVerification: true`, `minPasswordLength: 8`, `maxPasswordLength: 128`, `revokeSessionsOnPasswordReset: true`, `sendResetPassword`), `emailVerification` (`sendOnSignUp: true`, `sendOnSignIn: true`, `autoSignInAfterVerification: true`, `sendVerificationEmail`), `socialProviders.google` (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`), `account.accountLinking` (`enabled: true`, `trustedProviders: ["google"]`), and `nextCookies()` as the last plugin. Use Better Auth's native `authClient` methods (`signIn.email`, `signIn.social`, `signUp.email`, `requestPasswordReset`, `resetPassword`, `sendVerificationEmail`, `signOut`) without custom auth token/crypto reimplementation.
- **Localized Transactional Emails**: Send verification and password reset emails through Resend inside Better Auth's native callbacks, resolving the active locale (`en` or `pt-BR`) from request cookie/referer/`Accept-Language` headers. When `RESEND_API_KEY` is missing or placeholder (`re_your_api_key_here`), fall back in non-production to logging the email payload and link to the server console so local dev and automated tests run without external email keys.
- **i18n Routing & Dictionaries**: Adopt `next-intl` with `locales: ["en", "pt-BR"]`, `defaultLocale: "en"`, and `localePrefix: "always"` via `next-intl/plugin`, localized routing/navigation helpers, JSON message catalogs (`en`, `pt-BR`) covering Common, Landing, Auth (including Better Auth error codes), and Dashboard, and a shared Shadcn `LocaleSwitcher` client component.
- **Next.js 16 Proxy & DAL Boundaries**: Implement `src/proxy.ts` combining `next-intl` middleware (excluding `/api`, `_next`, static assets) with an optimistic Better Auth session-cookie redirect for protected `/[locale]/dashboard` routes. Enforce true authorization in `src/lib/session.server.ts` via `React.cache` and `auth.api.getSession` (`requireAuthenticatedSession` in `(app)/layout.tsx` and `DashboardView`, `redirectIfAuthenticated` in `(auth)/(guest)/layout.tsx`, keeping `/verify-email` directly under `(auth)/` so `autoSignInAfterVerification` works), and keep Client Components isolated from `*.server*` and Drizzle imports per ESLint rules.
- **Shadcn UI & Form Architecture**: Compose official `@shadcn/login-03` and `@shadcn/signup-03` patterns (muted full-height background, centered branding header, `Card` + `FieldGroup` + `Field` + `FieldSeparator` + `Input` + `Button` + `Alert` + `Spinner` + `@base-ui/react` `Toaster`), plus consistent sister cards for `forgot-password`, `reset-password`, and `verify-email`. All auth forms use `react-hook-form` with `zodResolver` (`@hookform/resolvers/zod`) and `<Controller>` wrapping Shadcn `<Field data-invalid={fieldState.invalid}>`, `<FieldLabel>`, `<Input aria-invalid={fieldState.invalid} />`, and `<FieldError errors={[fieldState.error]} />` per `ui.shadcn.com/docs/forms/react-hook-form`, strictly obeying the repo's Shadcn linter and ESLint single-component-per-file rules.

## Testing Decisions

- **Unit & Schema Validation**: Test Zod schemas and Better Auth error-code-to-i18n-key mapping purely in Vitest (`node`).
- **PostgreSQL Integration**: Test Better Auth server flows directly against ephemeral `postgres-test` (`createTestDb()`) via `auth.api` (sign-up creating `user`/`account`/`verification`, blocking unverified sign-in with `EMAIL_NOT_VERIFIED`, verifying via token and enabling sign-in, requesting password reset and resetting password while revoking existing sessions, and resolving session in DAL). Mock only the email transport boundary when verifying callback invocation.
- **Client Component UI**: Test auth forms (`jsdom` + Testing Library) for client validation, `EMAIL_NOT_VERIFIED` resend flow, and error rendering without mocking internal state.
- **End-to-End (Playwright)**: Verify locale routing & switching (`/en` ↔ `/pt-BR`), protected dashboard redirect when logged out, full email sign-up → DB verification token → verify email → dashboard → sign-out → sign-in → password reset flow, and zero horizontal overflow on desktop & mobile.

## Out of Scope

- Additional OAuth providers (GitHub, Apple, etc.), 2FA/passkeys, or organization/RBAC roles.
- Stripe billing portal integration inside the dashboard (remains untouched in existing API routes).
- Custom email builder/React Email template packages beyond clean HTML/text templates via `resend`.
