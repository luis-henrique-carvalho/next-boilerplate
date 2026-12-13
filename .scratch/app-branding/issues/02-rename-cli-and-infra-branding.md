# 02: `pnpm app:rename` CLI & Full Infra / Grafana / Docs / `.scratch/` Rename

**What to build:** Add `scripts/rename-app.mjs` (`pnpm app:rename "<App Name>"`) to rename static project identifiers when cloning the boilerplate, rename `package.json`, `.env.example`, `docker-compose*.yml`, `docker/observability/grafana/*`, `.github/workflows/ci.yml`, `playwright.config.ts`, `src/test-utils/test-postgres-lifecycle.ts`, `README.md`, `GLOSSARY.md`, `docs/`, and `.scratch/` to `Next-Boilerplate` / `next-boilerplate` / `next_boilerplate`.

**Blocked by:** 01: Central App Config & Runtime / i18n Brand Parameterization

**Status:** done

- [x] `scripts/rename-app.mjs` (`pnpm app:rename`) supports `--dry-run` and renames display name, kebab-case slug, and snake_case DB identifiers cleanly across `app-config.ts`, `package.json`, `.env.example`, Docker Compose, Grafana, CI, and docs
- [x] Infra, Docker Compose (`next-boilerplate`), Grafana provisioning/dashboard (`next-boilerplate-overview`), CI, `test-postgres-lifecycle.ts`, `README.md`, `GLOSSARY.md`, `docs/adr/`, and `.scratch/` are updated to `Next-Boilerplate`
- [x] Both Docker Compose configurations validate and the requested legacy-brand scan returns no matches.

Verification pending: `./.agents/scripts/verify.sh --quick` could not finish because worktree dependencies are missing and registry access failed; the E2E suite was not run.
