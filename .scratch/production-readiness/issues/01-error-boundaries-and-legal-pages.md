# 01: Localized Error Boundaries & Public Legal Pages (/terms, /privacy)

**What to build:** Add localized Next.js App Router runtime error boundaries (`[locale]/error.tsx`, `[locale]/(app)/error.tsx`, and root `global-error.tsx`) with safe retry and home navigation actions, and create public localized `/[locale]/terms` and `/[locale]/privacy` boilerplate pages linked from the Landing footer and Auth forms.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Runtime errors inside localized routes render branded localized recovery UI invoking `reset()` and offering a return-home link
- [x] Root `global-error.tsx` renders a clean fallback with reload control if the root layout fails
- [x] `/[locale]/terms` and `/[locale]/privacy` render structured, generic SaaS boilerplate sections in `en` and `pt-BR` with `Legal` i18n namespace parity
- [x] Landing footer and Auth forms include accessible links to localized Terms and Privacy pages
- [x] Component tests (`error.tsx` reset) and Playwright E2E checks pass on desktop and mobile
