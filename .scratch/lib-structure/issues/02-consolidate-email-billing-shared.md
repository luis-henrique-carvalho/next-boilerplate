# 02: Consolidate Email, Billing, and Shared Helpers in `src/lib/`

**What to build:** Move `resend.ts` into `src/lib/email/resend.ts`, `stripe.ts` into `src/lib/billing/stripe.ts`, and `app-url.ts` + `highlighter.tsx` into `src/lib/shared/`, leaving only `utils.ts` and `utils.test.ts` at `src/lib/` root, and update all imports and `vi.mock` paths across `src/`.

**Blocked by:** None (can run in parallel with 01 on disjoint files)

**Status:** ready-for-agent

- [ ] `src/lib/email/resend.ts`, `src/lib/billing/stripe.ts`, `src/lib/shared/app-url.ts`, and `src/lib/shared/highlighter.tsx` exist in their domain folders and old top-level files are removed
- [ ] Only `utils.ts` and `utils.test.ts` remain as files at the root of `src/lib/`
- [ ] All imports and `vi.mock` calls across `src/` point to the new domain paths
- [ ] `./.agents/scripts/verify.sh --quick` passes cleanly
