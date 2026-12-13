# 04: Localized Landing Pricing Section & Dashboard Plan Summary

**What to build:** Add a localized Pricing section on `/[locale]` comparing `Free` and `Pro` plans with a Monthly/Annual billing toggle, configurable Free Trial badge, and context-aware CTAs (routing guests to sign-up and signed-in users to `/[locale]/billing`), plus a compact current `Plan` summary card on `/[locale]/dashboard` displaying active `Subscription` / trial status and linking directly to `/[locale]/billing`.

**Blocked by:** 02: Stripe Checkout & Customer Portal Server Functions + /billing Page

**Status:** done

- [x] Landing page `/[locale]` displays localized `Free` and `Pro` Pricing cards with an interactive Monthly/Annual toggle and conditional Free Trial highlight
- [x] Authenticated `/[locale]/dashboard` renders a localized current `Plan` summary card reflecting live `Subscription` / trial status and linking to `/[locale]/billing`
- [x] All Pricing and Dashboard plan strings are localized in `en` and `pt-BR` with full key parity
- [x] Playwright E2E verifies Pricing toggle and Dashboard plan card rendering with zero horizontal overflow on desktop and mobile in both locales
