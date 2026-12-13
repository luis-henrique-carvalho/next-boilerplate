# Next-Boilerplate Domain Glossary

Canonical terms for authentication, session lifecycle, and localization across the codebase.

## Language

**User**:
A verified or pending person identity persisted in the auth database with a unique email address.
_Avoid_: Account (reserved for auth provider links), Member, Profile

**Account**:
An authentication provider credential or OAuth link (such as email/password or Google) attached to a **User**.
_Avoid_: User, Tenant, Workspace

**Session**:
An active, revocable authentication grant issued to a **User** and tracked by cookie and database token.
_Avoid_: Login state, Auth cookie alone

**Verification**:
A time-bounded single-use token record used to confirm email ownership or authorize password reset for a **User**.
_Avoid_: OTP code (when link-based), Confirmation object

**Locale**:
An active application language identifier (`en` or `pt-BR`) carried in the URL path prefix and user preference cookie.
_Avoid_: Lang, Language code, Region

**Plan**:
A server-defined billing tier (`free` or `pro`) mapped to Stripe price identifiers (`monthly` / `annual`) without trusting client-supplied prices.
_Avoid_: Tier object, Product SKU

**Subscription**:
A persisted Stripe billing lifecycle record (`active`, `trialing`, `past_due`, `canceled`, `incomplete`) owned by a **User**, including trial eligibility and period boundaries.
_Avoid_: Membership, Plan status alone

**StorageObject**:
A binary file stored in S3-compatible object storage under a **User**-scoped key, validated by MIME allowlist, size limit, and magic bytes.
_Avoid_: Attachment (unless domain-specific), Blob record

**BackgroundJob**:
A durable, step-based asynchronous Inngest workflow (such as email delivery or LLM inference) triggered by an authenticated server boundary or scheduled cron.
_Avoid_: Cron script, Queue item alone

**ObservabilityProvider**:
The configured telemetry backend mode (`none`, `otel`, or `sentry`) governing tracing, structured logging sinks, and client error reporting.
_Avoid_: Monitoring driver, APM adapter

**CorrelationContext**:
Request- and job-scoped execution metadata (`requestId`, `traceId`, `spanId`, **User** identifier, and **Locale**) propagated across HTTP boundaries and **BackgroundJob** invocations.
_Avoid_: Trace bag, Log context alone

**ClientErrorReport**:
A sanitized, size-bounded browser failure payload emitted by client error boundaries and forwarded to the active **ObservabilityProvider**.
_Avoid_: Crash dump, Frontend log
