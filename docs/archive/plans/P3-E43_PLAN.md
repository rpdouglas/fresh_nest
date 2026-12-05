---
epic: P3-E43
title: Admin Portal Modernization (App Shell, Live Home, Deep Links & Performance) — Plan
strategy: Strategy 2
status: Approved (2026-11-30)
---

# P3-E43 PLAN — Admin Portal Modernization

**Phase A written:** 2026-11-30 · **Status:** ✅ Approved — Strategy 2 & [ADR-023](../../decisions/ADR-023-lucide-react-icons.md) accepted (2026-11-30)
**Spec:** [`../projects/P3-E43.md`](../projects/P3-E43.md) · **Analysis:** [`../reports/admin-ui-modernization-analysis-2026-11-30.md`](../reports/admin-ui-modernization-analysis-2026-11-30.md)

---

## Personas Served
- **P12 Lauren Arsenault (Owner, primary):** <10s live triage on `/admin` Home (overdue leads, Won→Camelo queue, unsigned agreements, exact pending bookings, reviews); ≤2-tap phone navigation; clear Ops Hub handoff.
- **P16 Ryan (Manager, primary):** Direct `/admin/leads/:leadId` deep links from assignment emails/SMS; Home "My Leads" snapshot; strict Owner-only isolation of `Team & Roles`.
- **P3 Margaret Storey (Accessibility floor):** `min-h-[48px]` touch targets, `text-base` (16px+) body copy, ≥4.5:1 WCAG AA contrast, keyboard/focus-trapped drawers & command palette, zero horizontal overflow at `360px`–`768px`.
- **P1 Diane / P5 Sophie (Bilingual EN/FR):** 100% EN/FR `t()` parity; zero public pricing (`noPricing.test.ts`).

## Schema Audit (Common to All 3 Strategies)
- **Zero invented Firestore fields. Zero new collections. Zero `firestore.rules` or `firestore.indexes.json` changes.**
- Booking aggregate counters use Firestore `getCountFromServer()` over existing single-field `bookings.status` index (`status == 'pending'`, `status == 'confirmed'`, and total collection count).
- Lead counts (overdue, new, Won unsynced `stage === 'won' && !camelo`, My Leads) read existing `bookings` fields (`pipeline`, `camelo`, `createdAt`, `createdBy`) via `usePipeline` + `@freshnest/shared`.
- Agreement awaiting-signature counts read existing `agreements` (`status`) via `listAgreements()` wrapped in TanStack Query.
- Pending review counts read existing `reviews` (`approved == false`, `rejected == false`).
- Single-record deep-link fallback reads existing `bookings/{id}` and `agreements/{id}` via `getDoc` under existing `isOffice()` rules.
- `COMPLIANCE.md` check: moving `/admin/*` out of public `Layout` **improves privacy** by stopping public GA4 `page_view` tracking and `JsonLd` injection on internal admin routes; no client PII is placed in `localStorage`/`sessionStorage` or URL query strings (only opaque Firestore doc IDs in paths).

## Tailwind & Design-System Audit (Common to Strategies 1 & 2)
- Strictly Tailwind v3 (`apps/customer/tailwind.config.js`), zero v4 syntax (`@import "tailwindcss"`, `@theme`).
- Approved tokens only: `slate-brand`, `slate-dark`, `slate-light`, `slate-pale`, `cream`, `warm-white`, `sand`, `sand-dark`, `charcoal`, `text-muted`, `white`.
- Brand radius `rounded` (4px) only — fixes existing `rounded-full` avatar violation (`AdminPage.tsx:113`).
- Minimum `text-base` (16px) body text and `min-h-[48px]` interactive controls — fixes existing `text-sm` email (`AdminPage.tsx:128`) and off-token `LEAD_COLORS` hexes (`useAdminAnalytics.ts:10-14`).

---

## Strategy 1 — Minimal Bug Fixes & Standalone Shell Only (No Home, No Deep Links, No Palette)

Fix the correctness/performance bugs (`F12`, `F13`, `F14`, `N2`, `N4`, `N5`, `N6`) and move `/admin` into a standalone `AdminLayout` with a grouped left sidebar + phone bottom bar, keeping `Bookings` as the default screen and leaving deep links, Home "Today", alert URLs, and `Ctrl/⌘-K` for later.

- **Files changed:**
  - `apps/customer/src/App.tsx` (sibling `AdminLayout` route with `?tab=` redirects)
  - `apps/customer/src/components/layout/Layout.tsx` (remove `/admin` special-case branch)
  - `apps/customer/src/components/admin/layout/AdminLayout.tsx`, `AdminSidebar.tsx`, `AdminBottomNav.tsx`, `AdminTopBar.tsx`, `AdminAuthContext.tsx` (new; inline SVGs, no `lucide-react`)
  - `apps/customer/src/pages/AdminPage.tsx` (split into lazy route wrappers)
  - `apps/customer/src/components/admin/hooks/useBookings.ts`, `useAdminAnalytics.ts`, `useAgreements.ts` (new), `NewAgreementModal.tsx`
  - `apps/customer/src/i18n/locales/en.json`, `fr.json`
  - `apps/ops/src/components/AccountMenu.tsx` (default `ADMIN_PORTAL_URL` → `www.freshnestco.ca/admin`)
  - `apps/customer/e2e-admin/admin.spec.ts`
- **Persona impact:** Solves the marketing-site chrome, overflowing 13-tab strip, 50-booking counter bug, and bundle/fetch waste. Does **not** deliver P12's 10-second live triage Home screen (incl. Won→Camelo queue) or P16 Ryan's direct alert deep links.
- **Risks:** Lowest implementation risk, but leaves the core daily workflow pain (F3, F4, F6, F11) unsolved and forces a second layout/navigation pass later.
- **Size:** S–M (1–2 PRs).

---

## Strategy 2 — Owner-Aligned 3-PR Modernization (`lucide-react` Only + Live Home + Deep-Link Drawers + Zero-Dep Palette) ★ Recommended

Executes all locked `/grill-me` decisions in three clean, independently deployable PRs on the existing React 19 + Tailwind v3 stack with only one lightweight dependency addition (**`lucide-react`** via `ADR-023`):

### PR 1 — Slice 0 Correctness & Performance Hotfixes + `ADR-023` (`lucide-react`)
- Accept [ADR-023](../../decisions/ADR-023-lucide-react-icons.md) and install `lucide-react` in root workspace (`apps/customer` + `apps/fsm`).
- Fix `F12`: add Firestore `getCountFromServer()` aggregate query in `useBookingCounts.ts` (used by `useBookings.ts` so Total/Pending/Confirmed are always DB-accurate regardless of pagination or active filters).
- Fix `F14`: pass `enabled: isAuthorized && activeTab === 'analytics'` to `useAdminAnalytics()`.
- Fix `F13`: lazy-load all 13 tab components in `AdminPage.tsx` with `<Suspense>`.
- Fix `N2` & `N4`: add TanStack Query `useAgreements(enabled)` hook; decouple `NewAgreementModal` booking prefill from `AdminPage`'s 50-doc `bookingsState` via an on-open query.
- Fix `N5` & `N6`: align `useAdminAnalytics.ts` `LEAD_COLORS` to `design-system.md` hexes and update `apps/ops/src/components/AccountMenu.tsx` default `ADMIN_PORTAL_URL` to `https://www.freshnestco.ca/admin`.

### PR 2 — Standalone `AdminLayout`, Grouped Sidebar/Phone Bottom Bar, Nested Routes & Live-First Home ("Today")
- Move `/admin/*` out of public `Layout` (`App.tsx`, `Layout.tsx`) into `AdminLayout` + `AdminAuthProvider` (zero public Navbar/Footer/CookieBanner/InstallPrompt/`JsonLd`/GA4 marketing views).
- Add nested lazy routes (`/admin`, `/admin/leads`, `/admin/bookings`, `/admin/agreements`, `/admin/reviews`, `/admin/gallery`, `/admin/reports`, `/admin/dispatch`, `/admin/staff`, `/admin/checklists`, `/admin/pay-rates`, `/admin/settings`, `/admin/team`, `/admin/audit`) + `<AdminLegacyTabRedirect />` for all `?tab=` URLs + Owner-only route guard on `/admin/team`.
- Build `AdminSidebar` (240px desktop, 64px icon-collapsed tablet, grouped: Home · Clients & Sales · Website · Insights · Weekly Ops `ops.freshnestco.ca` · Team & FSM with bilingual *"FSM"* badges on Dispatch/Pay Rates · Admin), `AdminBottomNav` (5 `48px` phone targets: Home · Leads · Bookings · Agreements · More sheet), and `AdminTopBar` (`text-2xl` title, `Ctrl/⌘-K` trigger placeholder, EN/FR toggle, `rounded` Account menu).
- Add 1-line bilingual banner in `DispatchBoard.tsx` clarifying live weekly scheduling is in `ops.freshnestco.ca` during ADR-022 Phases 1–2.
- Build `AdminHomePage` ("Today") + `useAdminNavBadges`: Needs Attention action queue (Overdue leads, New leads, **Won leads unsynced to Camelo**, unsigned Agreements, exact Pending Bookings, Pending Reviews), My Leads snapshot (top 5 for signed-in user with 1-tap `tel:`), Quick Actions strip (`New Booking`, `New Agreement`, `Register Staff`), Operations Hub direct-links card (4 `ops.freshnestco.ca` hubs), and Month KPI strip.
- Remove 400ms `<AnimatePresence mode="wait">` lag on section switches; fix `rounded-full` avatar and `text-sm` email.
- Replace P3-E33 desktop pixel snapshots in `apps/customer/e2e-admin/admin.spec.ts` with behavioural, `@axe-core/playwright`, responsive overflow (`360px`/`390px`/`768px`/`1280px`), `?tab=` redirect, and Manager isolation tests (closes `F20`).

### PR 3 — Record Deep Links, Slide-Over `AdminDetailDrawer`, Alert URLs & Zero-Dep `Ctrl/⌘-K` Palette
- Build reusable `AdminDetailDrawer` (`apps/customer/src/components/admin/ui/AdminDetailDrawer.tsx`) reusing `useDialogBehavior` & `PHONE_STICKY_ACTIONS`.
- Wire deep-link routes `/admin/leads/:leadId`, `/admin/bookings/:bookingId`, and `/admin/agreements/:id` with direct `getDoc` fallback (`useBookingById`, `useAgreementById`) so any record opens directly from a shared link or alert even outside the active page/filter.
- Wire `/admin/leads/<bookingId>` deep links into `functions/src/leadEmailTemplates.ts`, `functions/src/triggers/pipeline.ts`, and `functions/src/scheduled/leadDigest.ts` (plus unit tests in `functions/test/leads.test.ts`).
- Build zero-dep `AdminCommandPalette` (`Ctrl/⌘-K` on top of `AdminDialog`) supporting authorized routes (respecting `isOwner`), Ops Hub hubs, quick actions, EN/FR switch, and instant filtering of loaded open leads & active staff.
- Add shared bilingual `StatusBadge` component across Leads, Bookings, Agreements, and Reviews + sticky table headers and consistent page headers.

- **Files changed (summary across PRs 1–3):**
  - `docs/decisions/ADR-023-lucide-react-icons.md`, `package.json`, `package-lock.json`
  - `apps/customer/src/App.tsx`, `components/layout/Layout.tsx`, `pages/AdminPage.tsx` (replaced/refactored into route pages)
  - `apps/customer/src/components/admin/layout/*` (new: `AdminLayout`, `AdminAuthContext`, `AdminSidebar`, `AdminBottomNav`, `AdminMoreSheet`, `AdminTopBar`, `AdminCommandPalette`, `adminNav.ts`)
  - `apps/customer/src/components/admin/home/*` (new: `AdminHomePage`, `NeedsAttentionCard`, `MyLeadsCard`, `OpsHubBridgeCard`)
  - `apps/customer/src/components/admin/ui/AdminDetailDrawer.tsx`, `StatusBadge.tsx` (new)
  - `apps/customer/src/components/admin/hooks/useBookingCounts.ts`, `useAgreements.ts`, `useAdminNavBadges.ts`, `useRecordById.ts` (new) + updates to `useBookings.ts`, `useAdminAnalytics.ts`
  - `apps/customer/src/components/admin/{BookingsTable,PipelineTab,DispatchBoard}.tsx`, `agreements/{AgreementsTab,NewAgreementModal}.tsx`
  - `apps/customer/src/i18n/locales/{en,fr}.json`
  - `apps/customer/e2e-admin/admin.spec.ts` + new unit tests (`AdminLayout.test.tsx`, `AdminHomePage.test.tsx`, `AdminCommandPalette.test.tsx`, `useBookingCounts.test.ts`)
  - `apps/ops/src/components/AccountMenu.tsx`
  - `functions/src/{leadEmailTemplates,triggers/pipeline,scheduled/leadDigest}.ts` + `functions/test/leads.test.ts`
- **Persona impact:** Delivers 100% of P12 Lauren's, P16 Ryan's, P3 Margaret's, and P1/P5 bilingual goals in small, low-risk reviewable PRs while honoring ADR-022 Phase 1–2 reality.
- **Risks:** Moderate surface area across routing and `e2e-admin`; mitigated by 3-PR slicing (PR 1 ships zero visual risk first), `?tab=` redirects, `Brand_Auditor`/`Data_Steward`/`Linguistic_Auditor` gates on every PR, and full emulator E2E verification.
- **Size:** L (3 PRs, ~1.5–2 sprints).

---

## Strategy 3 — Full Headless UI Stack Re-Platform (`lucide-react` + `cmdk` + Radix UI + TanStack Table + Mobile Card Rewrite)

Everything in Strategy 2, plus adopting `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-tooltip`, `cmdk`, and `@tanstack/react-table` via multiple ADRs, and rewriting `BookingsTable`, `StaffTable`, `AuditLogsTable`, and `AgreementsTab` onto TanStack Table with full responsive phone card views.

- **Files changed:** Everything in Strategy 2 + full rewrites of `BookingsTable.tsx`, `StaffTable.tsx`, `AuditLogsTable.tsx`, `AgreementsTab.tsx`, `AdminDialog.tsx`, plus 4–5 new packages and ADRs.
- **Persona impact:** Strongest long-term table ergonomics on phones (subsumes P3-E33 phase 2), but delays shipping the shell, Home screen, and Ryan's deep links by weeks.
- **Risks:** High dependency churn (Radix + React 19 peer quirks, Tailwind v3 styling overhead, large PR diffs touching every admin table test); contradicts the owner's `/grill-me` decision for minimal dependencies (`lucide-react` only).
- **Size:** XL (3–4 sprints).

---

## Strategy Comparison

| Dimension | Strategy 1 (Bug Fixes + Shell Only) | Strategy 2 (3-PR Live Home + Deep Links + `lucide-react`) ★ | Strategy 3 (Full Headless Stack + Table Rewrite) |
|---|---|---|---|
| Fixes `F12`/`F13`/`F14`/`N2`–`N6` | Yes | **Yes (PR 1, zero visual risk)** | Yes |
| Standalone shell + grouped sidebar + phone bottom bar | Yes | **Yes (PR 2)** | Yes |
| Live-first Home ("Today" + Won→Camelo queue + Ops Hub card) | No | **Yes (PR 2)** | Yes |
| Record deep links + `AdminDetailDrawer` + alert email/SMS URLs | No | **Yes (PR 3)** | Yes |
| `Ctrl/⌘-K` command palette | No | **Yes (zero-dep, PR 3)** | Yes (`cmdk`) |
| New npm dependencies (ADR) | 0 | **1 (`lucide-react`, ADR-023)** | 5+ (`lucide-react`, `cmdk`, Radix, TanStack Table) |
| Matches locked `/grill-me` decisions | Partial | **100% Exact Match** | Exceeds scope |
| Size / Risk | S–M / Low | **L (3 small PRs) / Low–Medium** | XL / High |

---

## Gate

**HALT — awaiting human approval of:**
1. **Strategy 2** (3-PR phased rollout), and
2. **Draft [ADR-023](../../decisions/ADR-023-lucide-react-icons.md)** (`lucide-react` icon library).
