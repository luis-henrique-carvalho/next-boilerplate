# 02: Transactional Welcome Email Templates & Inngest Onboarding BackgroundJob

**What to build:** Create a reusable localized transactional email layer (`src/lib/email/`) using `RESEND_FROM_EMAIL` and non-production console fallback, add a durable `sendWelcomeEmailJob` `BackgroundJob` on Inngest (`app/user.welcome`), clean up the existing toy Inngest job templates into documented boilerplate examples, and trigger `app/user.welcome` from Better Auth lifecycle hooks when a `User` verifies their email or signs up via Google OAuth for the first time without blocking auth responses if Inngest is unreachable.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Transactional email helpers render localized (`en` and `pt-BR`) HTML/text welcome emails using `RESEND_FROM_EMAIL` and log safely to console when `RESEND_API_KEY` is missing or placeholder in non-production
- [x] `sendWelcomeEmailJob` is registered on the Inngest serve route and executes welcome email delivery inside a durable retriable step
- [x] Email verification completion and first-time OAuth user creation enqueue `app/user.welcome` with `{ userId, email, name, locale }` best-effort without failing auth if `inngest.send` rejects
- [x] Unit and Postgres integration tests verify email rendering, console fallback, Inngest step execution, and non-blocking auth hook dispatch
