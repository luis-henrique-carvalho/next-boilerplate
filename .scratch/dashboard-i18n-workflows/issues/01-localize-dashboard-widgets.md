# 01: Full Dashboard Widgets Localization (en & pt-BR)

**What to build:** Replace all hardcoded English copy across the Dashboard template widgets (`SectionCards`, `ChartAreaInteractive`, `DataTable`, toolbar, pagination, row actions, and detail viewer) with `next-intl` translations and locale-aware number/date formatting across `en` and `pt-BR`, keeping the clean boilerplate demo data structure intact.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] All headings, metric descriptions, trend badges, chart labels/range selectors, table headers, filter tabs, status badges, pagination controls, and drawer labels read from `Dashboard` i18n messages
- [x] `messages/en/dashboard.json` and `messages/pt-BR/dashboard.json` maintain 100% key parity passing `routing.test.ts`
- [x] `/pt-BR/dashboard` renders zero leftover hardcoded English demo strings (such as `"Total Revenue"` or `"Visitors for the last 6 months"`)
- [x] Playwright E2E verifies localized Dashboard rendering and zero horizontal overflow on desktop (`1440x900`) and mobile (`390x844`)
