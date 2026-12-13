# 03: Local OpenTelemetry LGTM Docker Profile and Environment Docs

**What to build:** Add an optional local open-source observability stack (`grafana/otel-lgtm`) under a Docker Compose `observability` profile (without slowing down default `pnpm db:up` or tests), convenience scripts (`obs:up` / `obs:down`), and complete `.env.example` and `README.md` documentation covering `none`, `otel` (Grafana LGTM / OTLP), and `sentry` modes.

**Blocked by:** 01: Dual-Provider Observability Core, Structured Logger, and Request Correlation

**Status:** done

- [x] Docker Compose adds `otel-lgtm` under `profiles: ["observability"]` with Grafana mapped to port `3001` (avoiding Next.js port `3000`) and OTLP ports `4317`/`4318`
- [x] Default `pnpm db:up` and test lifecycles remain unchanged unless `--profile observability` or `obs:up` is explicitly invoked
- [x] `.env.example` documents `OBSERVABILITY_PROVIDER`, `NEXT_PUBLIC_OBSERVABILITY_PROVIDER`, `LOG_LEVEL`, `SLOW_QUERY_THRESHOLD_MS`, OTLP endpoint/headers/service name, and Sentry DSN/build variables with safe zero-config defaults
- [x] `README.md` documents how to enable and verify both the Open Source (OTel + Grafana LGTM) and Sentry workflows locally and in production
