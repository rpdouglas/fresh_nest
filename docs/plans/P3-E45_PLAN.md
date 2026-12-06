# P3-E45 Plan — Unified Business Home & Business-Domain Navigation

**Epic:** [`projects/P3-E45.md`](../projects/P3-E45.md) · **Approved Approach:** Strategy 1 (Balanced Business Command Center + Business-Domain Sidebar, approved via `/grill-me` + `/goal` on 2026-12-06)

---

## Strategy 1 — Unified Business Command Center + Business-Domain Sidebar *(Approved)*

- **Summary:** Elevate `/today` into a unified Fresh Nest Business Home (Quick Actions + 4 cross-domain KPI tiles + ONE unified `Needs attention` card merging `Sales & Quotes` above Camelo `Paperwork`/`Yesterday`/`Coming up` + non-overlapping `Incoming Quotes` & `My Active Follow-Ups` + `Live Today` shifts + Performance/Kudos below + folded `Schedule check` & `Trends`). Reorganize `OfficeNav` into one cohesive business-domain sidebar with live count badges (`Leads`, `Bookings`, `Agreements`, `Reviews`), collapsible `Website & Insights` and `Admin` sections, and a 5-tab mobile bottom bar (`Today · Leads · Bookings · Schedule · Menu`).
- **Files changed:**
  - `apps/ops/src/admin/components/hooks/useAdminNavBadges.ts` (treat `/today` as Home for proactive badge hydration)
  - `apps/ops/src/components/HubTabs.tsx` (suppress `Home pages` sub-tab bar on `/today` and `/live`)
  - `apps/ops/src/components/layout/OfficeNav.tsx` + `OfficeNav.test.tsx` (unified business-domain desktop sidebar with badges + collapsible secondary groups, 5-tab mobile bottom bar + grouped `Menu` sheet)
  - `apps/ops/src/components/home/useTodayCrmData.ts` (shared live-Firebase hook computing non-overlapping `incomingQuotes`, `myActiveFollowUps`, KPI counts, attention counts, and updating `LEADS_BADGE_QUERY_KEY`)
  - `apps/ops/src/components/home/IncomingQuotesCard.tsx` & `MyFollowUpsCard.tsx` (non-overlapping live previews with `EN`/`FR` badges, `Ref #`, stage/SLA pills, quoted $, 48px `tel:` buttons)
  - `apps/ops/src/components/home/TodayKpiStrip.tsx` & `SalesAttentionGroup.tsx` (Quick Actions + 4 cross-domain KPI tiles; `Sales & Quotes` sub-group inside unified `Needs attention`)
  - `apps/ops/src/components/DashboardView.tsx` (compose the unified Business Home layout while preserving all Camelo queries, `Paperwork`/`Coming up` groups, `Scorecards`, `Recent kudos`, `Schedule check`, and `Trends`)
  - `apps/ops/src/App.tsx` (wire live `useAdminNavBadges` to `OfficeNav`, pass quick actions to `DashboardView`, remove redundant mobile hamburger button, update `Today` page title)
  - `apps/ops/src/i18n/locales/{en,fr}.json` (EN/FR keys with 100% parity)
  - `apps/ops/src/components/home/TodayCrmSection.test.tsx` (updated/expanded unit tests for non-overlapping Incoming Quotes + My Active Follow-Ups + unified Business Home)
  - `apps/ops/e2e/tests/{helpers.ts,reports.spec.ts,phone.spec.ts,signin.spec.ts}` (update nav helpers and add assertions for unified sidebar, phone bottom bar + Menu sheet, and Business Home)
- **Persona impact:** P12 Lauren and P16 Ryan get 10-second full-business visibility above the fold; P1/P5 French clients get visible `EN`/`FR` pills on incoming quotes; P3 Margaret keeps 48px targets & 16px body floor; zero impact on contractors (`/me/*`) or public `apps/customer`.
- **Risks:** Low–medium; updating `OfficeNav` requires updating `apps/ops/e2e/tests/helpers.ts`, `reports.spec.ts`, and `phone.spec.ts` nav assertions, and ensuring `LiveToday` + `Needs attention` preserve exact `dashboard.spec.ts` and `live.spec.ts` selectors. Mitigated by running full unit + typecheck + CI `ops-e2e` verification.
- **Schema audit:** Zero Firestore schema changes; zero `firestore.rules` changes.

## Strategy 2 — Tabbed Landing Page + Compact 6-Hub Sidebar *(Alternative)*
- Put a top tab switcher (`Overview | Sales & CRM | Operations | Live Board`) on `/today` and collapse all 16 destinations into 6 top-level hubs with sub-tabs.
- **Tradeoff:** Shorter sidebar, but adds an extra click to reach Agreements, Gallery, Settings, and Audit Log.

## Strategy 3 — Bento Widget Home + Pinned Daily Menu *(Alternative)*
- Render a modular bento grid of 5 live-row cards on `/today` with a pinned Daily Work list and accordion groups in the sidebar.
- **Tradeoff:** Higher visual density on `/today` and more Firestore/Camelo concurrent widgets above the fold on mobile.
