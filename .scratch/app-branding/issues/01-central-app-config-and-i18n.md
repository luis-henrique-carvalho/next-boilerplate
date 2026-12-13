# 01: Central App Config & Runtime / i18n Brand Parameterization

**What to build:** Create `src/lib/shared/app-config.ts` (defaulting to `"Next-Boilerplate"`, overridable via `NEXT_PUBLIC_APP_NAME`), wire auth, email transport/welcome, observability `serviceName`, Inngest client ID, SEO metadata, and `global-not-found` to it, parameterize `messages/{en,pt-BR}/*.json` with `{appName}` / contact email placeholders, and update callers and tests.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `src/lib/shared/app-config.ts` exports `DEFAULT_APP_NAME = "Next-Boilerplate"`, `toAppSlug()`, `toDbName()`, and `getAppConfig()` with unit tests
- [ ] Auth, email transport/templates, observability default `serviceName`, Inngest client (`id` and middleware name), and metadata (`layout.tsx`, `global-not-found.tsx`) read from `getAppConfig()`
- [ ] `messages/en/*.json` and `messages/pt-BR/*.json` replace hardcoded `NotebookAi` strings with `{appName}` (and `{legalEmail}` / `{privacyEmail}` in `legal.json`) and all UI/RSC/email callers pass the parameterized values
- [ ] Unit, integration, and `e2e/auth-i18n.spec.ts` tests pass with `./.agents/scripts/verify.sh --quick`
