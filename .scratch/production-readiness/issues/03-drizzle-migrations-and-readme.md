# 03: Drizzle Baseline Migrations & Comprehensive README.md

**What to build:** Generate versioned Drizzle SQL migrations under `drizzle/` once all boilerplate schema changes (`stripe-billing` tables) are landed, add a `db:migrate` script if absent, verify migration application against ephemeral Postgres, and author a complete root `README.md` documenting stack, quick start, Docker Compose services (Postgres + VersityGW), environment variables, Stripe webhooks, Inngest (`inngest:dev` and `step.ai`), i18n workflow, and test verification.

**Blocked by:** `stripe-billing` 01: Billing Schema, Server Plan Catalog & Entitlement Queries

**Status:** done

- [x] Versioned Drizzle SQL migrations and journal exist under `drizzle/` matching the complete boilerplate schema with zero pending drift
- [x] Running Drizzle migrations from a fresh PostgreSQL database succeeds cleanly
- [x] Root `README.md` accurately documents setup, scripts, `.env.example` variables, local VersityGW S3, Stripe CLI webhooks, Inngest dev + `step.ai`, i18n namespaces, and `./.agents/scripts/verify.sh --e2e`
- [x] Full `./.agents/scripts/verify.sh --e2e` suite passes cleanly after final edits
