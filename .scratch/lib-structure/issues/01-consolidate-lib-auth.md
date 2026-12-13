# 01: Consolidate Auth & Session Modules into `src/lib/auth/`

**What to build:** Move `auth.ts` (renamed to `auth.server.ts` with `import "server-only"`), `auth-client.ts`, `session.server.ts`, `session.server.test.ts`, and `session.types.ts` into `src/lib/auth/`, update all imports and `vi.mock` paths across the codebase, update `docs/agents/architecture.md`, and simplify `eslint.config.mjs` to rely on `src/**/*.server.ts`.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `src/lib/auth/` contains `auth.server.ts`, `auth-client.ts`, `session.server.ts`, `session.server.test.ts`, and `session.types.ts`, with old top-level auth/session files removed
- [ ] All imports and `vi.mock` calls across `src/` point to `@/lib/auth/*` (zero references to `@/lib/auth`, `@/lib/auth-client`, `@/lib/session.server`, or `@/lib/session.types`)
- [ ] `eslint.config.mjs` removes the hardcoded `"src/lib/auth.ts"` entry and `docs/agents/architecture.md` reflects the updated session paths
- [ ] `./.agents/scripts/verify.sh --quick` passes cleanly
