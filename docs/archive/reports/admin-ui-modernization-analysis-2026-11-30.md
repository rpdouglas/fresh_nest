# Admin Portal UI Modernization — Independent Analysis & Blueprint

**Date:** 2026-11-30
**Baseline Reviewed:** [`admin-portal-ux-review-2026-11-30.md`](admin-portal-ux-review-2026-11-30.md)
**Primary Personas:** P12 Lauren Arsenault (Owner), P16 Ryan (Manager) · **Accessibility Floor:** P3 Margaret Storey (`48px` targets, `16px` minimum body text, 4.5:1 WCAG AA contrast, full EN/FR via `t()`)
**Status:** Owner-aligned analysis & blueprint (decisions locked via `/grill-me`, 2026-11-30). No application code modified; implementation begins via Phase A epic (`P3-E43`) + draft ADR (`ADR-023` for `lucide-react`).

---

## 1. Executive Summary

The baseline UX review ([`admin-portal-ux-review-2026-11-30.md`](admin-portal-ux-review-2026-11-30.md)) accurately diagnosed why `/admin` feels like a marketing page stretched around 13 flat tabs instead of a modern operations workspace. **Every one of its 15 findings (`F1`–`F15`) verified true against the live codebase.**

However, cross-checking the report against the full Fresh Nest codebase and **ADR-022** (`apps/ops` merge + `P3-E42` Won Lead → Camelo bridge) surfaced **six additional architectural and product findings** that materially reshape the modernization blueprint:

1. **ADR-022 Operational Reality Gap (most important strategic correction):** Today, real weekly scheduling, live board, payroll hours, billing/invoicing, and cleaner visits run in **`apps/ops` (`ops.freshnestco.ca`)** on Camelo through Phases 1–2. Meanwhile, `apps/customer/admin`'s `DispatchBoard`, `PayRatesManager`, and `OperationsDashboard` hold test/legacy single-cleaner (`09:00–11:00`) data. Placing "Today's jobs from Dispatch" prominently on the Admin Home screen today (as baseline `R3` suggested) would surface empty/test data instead of live work. **Admin Home must lead with live workflows** — Leads/Pipeline, **Won Leads not yet synced to Camelo (`P3-E42`)**, E-Agreements awaiting signature (`P3-E39`), Pending Quote Requests, and Reviews — alongside direct handoff links to `ops.freshnestco.ca`'s 5 hubs.
2. **Hidden Data & Coupling Bugs Beyond `F12` & `F14`:**
   - `F12` (`useBookings.ts:81-83`): Counters aren't just capped at 50 — they also silently skew whenever `startDate`/`endDate`/`statusFilter`/`serviceFilter`/`languageFilter` are changed.
   - **Booking-prefill truncation (`AdminPage.tsx:172, 187`):** `AdminPage` passes `bookingsState.bookings` (capped at 50 and subject to Bookings filters!) into `AgreementsTab` and `PipelineTab` for `NewAgreementModal` prefill, AND `useBookings(isAuthorized)` runs unconditionally on every `/admin` tab even when `PipelineTab` opens its own 300-doc `onSnapshot` (`usePipeline.ts:34`).
   - **Pre-auth function error (`AdminPage.tsx:34`, `useAdminAnalytics.ts:32`):** `useAdminAnalytics()` fires `getAnalyticsKPIs` with no `enabled` flag, invoking an office-only callable before Firebase Auth even finishes.
   - **Marketing telemetry & SEO leakage (`Layout.tsx:26-37`):** Rendering `/admin` inside `Layout` injects LocalBusiness `JsonLd` and fires public GA4 `page_view` events for internal admin paths.
3. **Existing Design-System & Margaret Drift inside `/admin`:** `AdminPage.tsx:113` uses `rounded-full` (banned outside `apps/ops`), `AdminPage.tsx:128` uses `text-sm` for user email, `useAdminAnalytics.ts:10-14` hardcodes off-palette hex `LEAD_COLORS` (`#5b7e8f`, `#7a8f96` vs `design-system.md`'s `#547788`, `#5f727c`), and status chips diverge ad hoc across `BookingsTable`, `PipelineTab`, and `AgreementsTab`.
4. **Lead Alert Deep Links Are Missing in Cloud Functions:** Neither `functions/src/triggers/pipeline.ts` nor `functions/src/scheduled/leadDigest.ts` includes a direct URL to the assigned lead — wiring `/admin/leads/:leadId` unlocks one-tap triage for P16 Ryan and P12 Lauren directly from SMS/email alerts.
5. **Zero Icon/UI Libraries Currently Installed (`apps/customer/package.json`):** `lucide-react`, `cmdk`, `@radix-ui/*`, and `@tanstack/react-table` are not installed today; adding any package requires an ADR per `CLAUDE.md`.
6. **Visual Regression Harness Impact (`apps/customer/e2e-admin/admin.spec.ts`):** The P3-E33 visual suite explicitly locks desktop screenshots to the old 1280px layout (`desktop views are unchanged`, `?tab=`, `Admin Dashboard` H1) and already has open Codespace baseline drift (`ACTIVE_CYCLE.md` `F20`). Moving to the new shell requires updating `e2e-admin/` alongside the shell rollout.

---

## 2. Locked Owner Decisions (`/grill-me`, 2026-11-30)

| # | Decision Area | Locked Choice | Architectural Consequence |
|---|---|---|---|
| **D1** | **Operational Framing (ADR-022)** | **Design for today's Phase 1–2 reality** — lead with live client/office workflows; visually separate/de-emphasize legacy test-data FSM tabs while reserving clean sidebar slots for Phase 2–3 Ops Hub convergence | Home "Today" centers on live Pipeline, Won→Camelo sync queue, E-Agreements, Pending Bookings, Reviews & Ops Hub deep links — zero misleading test-data Dispatch widgets on Home |
| **D2** | **Visual System & Density** | **Strict `docs/design-system.md` Tailwind v3 tokens** (`slate-brand`, `warm-white`, `cream`, `sand`, `charcoal`, DM Sans, `rounded` 4px) scaled to app density + Margaret's `48px` / `16px` floor preserved | Zero design-system ADR churn; Brand_Auditor stays aligned; density comes from compact chrome/spacing (`text-2xl` titles, tighter white cards, sticky table headers), never smaller text or sub-48px controls |
| **D3** | **UI Libraries / Stack** | **Minimal targeted ADR: `lucide-react` only** | One lightweight ADR (`ADR-023`) for crisp, tree-shaken icons (also reusable for P10 icon-first UI in `apps/fsm`). Shell, command palette, dropdowns, slide-over drawers, and tables built on existing React 19 + Tailwind v3 + `AdminDialog`/`useDialogBehavior` |
| **D4** | **Deep Links & Inner Scope** | **Full shell + Home + deep-linkable records** (`/admin/leads/:id`, `/admin/bookings/:id`, `/admin/agreements/:id`) with slide-over detail drawers + update lead-assignment emails/SMS | Ryan & Lauren jump straight to the exact lead from alerts; inner table layouts stay intact in Phase 1–2 and get polished later |
| **D5** | **Deliverable** | **Save this blueprint in `docs/reports/`** (leaving the baseline UX review intact) | Ready to spawn Phase A epic `P3-E43` + draft `ADR-023` on owner go-ahead |

---

## 3. Audit of the Baseline Review (`F1`–`F15`) + New Codebase Findings

### 3.1 Verification of Baseline Findings

| Baseline ID | Verdict | Codebase Evidence & Independent Critique |
|---|---|---|
| **F1–F2** (13 flat tabs, verbose labels) | ✅ **Confirmed** | `apps/customer/src/components/admin/adminTabs.ts:2-18` renders 13 equal-weight horizontal tabs in `AdminSectionNav.tsx:53-76`, overflowing at 1280px with no overflow affordance. |
| **F3** (No work-waiting badges) | ✅ **Confirmed** | Zero badge counts in `AdminSectionNav.tsx`. Worse: `usePipeline.ts:56-69` *already* computes `{ myOpen, unassignedOpen, allOpen }`, so badges were simply never surfaced to navigation. |
| **F4** (No record deep links) | ✅ **Confirmed** | Single route `/admin` (`App.tsx:110`) with `?tab=` query param (`AdminPage.tsx:37-45`). Confirmed `functions/src/triggers/pipeline.ts` and `scheduled/leadDigest.ts` emit no record URLs. |
| **F5** (Two office apps feel split) | ✅ **Confirmed + Expanded** | `AdminSectionNav.tsx:12` links to `ops.freshnestco.ca` with a single generic "Operations ↗" button, and `apps/ops/src/components/AccountMenu.tsx:12` still defaults its back-link to `https://lilypad-freshnest.web.app/admin` instead of `https://www.freshnestco.ca/admin`. |
| **F6** (No global search) | ✅ **Confirmed** | Search is isolated inside `BookingsTable`, `PipelineTab`, and `AgreementsTab` individually. |
| **F7** (Admin inside marketing `Layout`) | ✅ **Confirmed + Worse** | `Layout.tsx:37-61` wraps `/admin` in `JsonLd`, public `Navbar`, desktop `Footer`, `CookieBanner`, `InstallPrompt`, and logs GA4 `page_view` for `/admin`. |
| **F8–F9** (200px ceremony header + 400ms tab wait) | ✅ **Confirmed** | `AdminPage.tsx:98-144` spends ~200px on `text-5xl` H1 + welcome + profile box; `AdminPage.tsx:149-332` uses `<AnimatePresence mode="wait">` with `duration: 0.2` exit + `0.2` enter (~400ms dead wait per switch). |
| **F10** (Marketing scale on data screens) | ✅ **Confirmed** | `py-20`, `max-w-content` (1240px cap), `gap-8`, and `p-6` tiles crowd dense tables. |
| **F11** (Bookings table as landing screen) | ✅ **Confirmed + Reframed** | Landing on Bookings buries incoming Pipeline leads, Won→Camelo syncs, and unsigned Agreements. **Reframed per D1:** Home must surface live Phase 1–2 workflows, not legacy test-data Dispatch jobs. |
| **F12** (Counter tiles wrong >50 bookings) | ✅ **Confirmed + Worse** | `useBookings.ts:81-83` computes `totalCount`/`pendingCount`/`confirmedCount` from the loaded `limit(50)` slice *and* active filters. Must switch to Firestore `getCountFromServer()` aggregate queries (server-accurate, negligible read cost). |
| **F13–F15** (Eager bundle, unconditional analytics, copy-paste) | ✅ **Confirmed + Worse** | `AdminPage.tsx:13-27` statically imports all 13 sections (including 886-line `DispatchBoard` and Recharts `AnalyticsDashboard`). `useAdminAnalytics()` (`AdminPage.tsx:34`) runs *without* `enabled: isAuthorized`. `useBookings(isAuthorized)` (`AdminPage.tsx:33`) also fetches on every tab even when unused. |

### 3.2 Net-New Findings Discovered in Codebase Audit

| New ID | Area | Evidence | Impact & Fix |
|---|---|---|---|
| **N1** | **Missing Won → Camelo Sync Queue** | `P3-E42` (`bookings.camelo`, `LeadDetailPanel.tsx`) | A Won lead that hasn't been pushed to Camelo yet is a live operational handoff gap between Fresh Nest and `apps/ops`. Home "Needs attention" and the Leads nav badge should explicitly surface `won && !camelo` leads. |
| **N2** | **Broken 50-booking cap on `NewAgreementModal` prefill** | `AdminPage.tsx:172, 187`, `AgreementsTab.tsx:17` | Passing `bookingsState.bookings` from `AdminPage` caps agreement prefill to whatever 50 bookings happen to match the Bookings tab filter. Decouple via a dedicated lightweight query inside `NewAgreementModal` (only when opened). |
| **N3** | **Double Firestore fetches on Pipeline** | `AdminPage.tsx:33` + `usePipeline.ts:34` | Opening Pipeline currently runs `useBookings` (50 docs) + `usePipeline` (`onSnapshot` 300 docs) + `useAdminAnalytics` (callable). Route-scoped data loading eliminates wasted reads and speeds up initial render. |
| **N4** | **`AgreementsTab` bypasses TanStack Query** | `AgreementsTab.tsx:44-76` | Uses manual `useState`/`useEffect` instead of `useQuery`, so agreement counts cannot be shared cleanly between Home, sidebar badges, and the Agreements screen without duplicate fetches. Wrap `listAgreements()` in `useAgreements(enabled)` using TanStack Query. |
| **N5** | **Brand/Margaret violations inside `AdminPage` & `Analytics`** | `AdminPage.tsx:113, 128`, `useAdminAnalytics.ts:10-14` | Avatar uses `rounded-full` (should be `rounded`); email uses `text-sm` (should be `text-base` or inside compact account popover); chart `LEAD_COLORS` uses non-token hexes (`#5b7e8f`, `#7a8f96`) instead of `#547788` / `#5f727c`. |
| **N6** | **Ops Hub back-link points to legacy `.web.app` URL** | `apps/ops/src/components/AccountMenu.tsx:12` | Defaults `ADMIN_PORTAL_URL` to `https://lilypad-freshnest.web.app/admin` instead of `https://www.freshnestco.ca/admin`. Easy 1-line fix alongside the cross-app nav alignment. |
| **N7** | **Visual regression suite locks old desktop UI** | `apps/customer/e2e-admin/admin.spec.ts:47-78` | Explicitly asserts `desktop views are unchanged` against old 1280px screenshots (`F20`). Must be modernized into route/accessibility/layout assertions + fresh baselines in the shell PR. |

---

## 4. Target Architecture & UX Blueprint

### 4.1 Standalone `AdminLayout` & Nested Routes (`App.tsx`)

Move `/admin/*` out of the public marketing `Layout` into a dedicated sibling root route (`AdminLayout`) so zero public marketing chrome (`Navbar`, `Footer`, `CookieBanner`, `InstallPrompt`, `JsonLd`, marketing GA4 `page_view`) renders on office screens:

```text
/admin                        → AdminHomePage ("Today" action workbench)
/admin/leads                  → PipelinePage (list/board)
/admin/leads/:leadId          → PipelinePage + LeadDetailDrawer (deep-linkable)
/admin/bookings               → BookingsPage
/admin/bookings/:bookingId    → BookingsPage + BookingDetailDrawer (deep-linkable)
/admin/agreements             → AgreementsPage
/admin/agreements/:id         → AgreementsPage + AgreementDetailDrawer (deep-linkable)
/admin/reviews                → ReviewsModerationPage
/admin/gallery                → GalleryManagerPage
/admin/reports                → ReportsPage (Marketing & Pipeline; Operations sub-tab clearly badged)
/admin/dispatch               → DispatchBoardPage (FSM Phase 2–3 preview group)
/admin/staff                  → StaffPage (incl. contractor lead owners)
/admin/checklists             → ChecklistTemplatesPage
/admin/pay-rates              → PayRatesPage
/admin/settings               → SettingsPage (Owner edit / Manager read-only)
/admin/team                   → TeamRolesPage (Owner-only route guard)
/admin/audit                  → AuditLogsPage
```

- **Backward compatibility:** `/admin?tab=<key>` redirects cleanly (`<Navigate replace />`) to the matching nested route so all bookmarks, existing docs, and browser history keep working.
- **Lazy loading per route:** Every section page uses `React.lazy()` with a lightweight in-shell `<Suspense>` skeleton — first load downloads only `AdminLayout` + `AdminHomePage` (removing 886-line `DispatchBoard` and Recharts from the initial chunk).
- **Auth Context:** Extract `useAdminAuth` into an `AdminAuthProvider` at `AdminLayout` so auth state, `isOwner`, and `user` flow down cleanly; `LoginPanel` and `AccessDeniedPanel` render in a clean centered card with EN/FR toggle and no public marketing clutter.

### 4.2 Grouped Navigation & Ops Hub Alignment (ADR-022 Phase 1–2 Aware)

Replaces the 13-tab strip (`AdminSectionNav`) with a **240px fixed left sidebar on desktop** (collapsible to 64px icons on tablet `768px–1023px`) and a **5-item `min-h-[48px]` bottom navigation bar on phones (`<768px`)**: `Home · Leads · Bookings · Agreements · More` (opening a full-height sheet for remaining sections).

| Group | Nav Items (`lucide-react` icon) | Live Badge Source | ADR-022 Alignment Note |
|---|---|---|---|
| — | **Home** (`LayoutDashboard`) | — | Action-oriented "Today" landing screen |
| **Clients & Sales** *(Primary daily work)* | **Leads** (`Kanban`) | Overdue / new leads + Won unsynced to Camelo | Core P3-E40 / P3-E42 workflow; default daily focus for Lauren & Ryan |
| | **Agreements** (`FileSignature`) | Sent / viewed (awaiting signature) | Core P3-E39 workflow |
| | **Bookings** (`CalendarCheck`) | Pending quote requests (`getCountFromServer`) | Core intake + phone/walk-in bookings |
| **Website** | **Reviews** (`Star`) | Pending moderation | Live public site moderation |
| | **Gallery** (`Images`) | — | Live before/after gallery (`SHOW_GALLERY = true`) |
| **Insights** | **Reports** (`BarChart3`) | — | Marketing & Sales Pipeline KPIs (Operations sub-tab clearly labelled) |
| **Weekly Ops (`ops.freshnestco.ca`)** | **Operations Hub ↗** (`ExternalLink`) | — | Clear sub-caption: *"Live board, Schedule, Payroll, Invoicing"*; opens `ops.freshnestco.ca` (matching `apps/ops/src/lib/hubs.ts` 5 hubs). In Phase 2–3, these absorb natively into this group. |
| **Team & FSM** *(Phase 2–3 / Setup)* | **Staff & Contractors** (`Users`) | — | Staff & contractor lead-owner registry |
| | **Checklists** (`ListChecks`) | — | Bilingual task list library |
| | **Dispatch** (`CalendarRange`) | — | Clearly badged *"FSM"* so office knows live weekly dispatch is in Ops Hub until Phase 3 |
| | **Pay Rates** (`DollarSign`) | — | FSM role pay rates |
| **Admin** | **Settings** (`Settings`) | — | Versioned policy settings (Managers read-only) |
| | **Team & Roles** (`ShieldCheck`) | — | **Owner-only** (hidden from Managers & command palette) |
| | **Audit Log** (`History`) | — | 7-year server-written audit trail |

- **Top Utility Bar (`h-16`, sticky):** Compact `font-display text-2xl` section title (replacing the 200px `text-5xl` ceremony header), **Search / Jump trigger (`Ctrl/⌘-K`, `min-h-[48px]`)**, compact **EN / FR toggle**, and **Account Menu** (`rounded` avatar + name/email + link to `www.freshnestco.ca` + Sign out).

### 4.3 Live-First Admin Home Screen ("Today")

Designed specifically for P12 Lauren's 10-minute check-in windows and P16 Ryan's "my leads at a glance" workflow — **100% backed by live Phase 1–2 production data** (zero new Firestore fields):

1. **Needs Attention (Action Queue):** Compact white card (`bg-white border border-sand rounded`) listing only items with count `> 0` (each row `min-h-[48px]`, clicking opens the pre-filtered view):
   - **Overdue leads** (exceeded 2h cleaning / 1h site-visit business-hours SLA) → `/admin/leads?filter=overdue`
   - **New uncontacted leads** → `/admin/leads?stage=new`
   - **Won leads not yet pushed to Camelo** (`stage === 'won' && !camelo`) → `/admin/leads?filter=unsynced`
   - **Agreements awaiting signature** (`sent` / `viewed`) → `/admin/agreements?status=awaiting`
   - **Pending bookings awaiting confirmation** (exact `getCountFromServer` count) → `/admin/bookings?status=pending`
   - **Reviews awaiting moderation** → `/admin/reviews`
2. **My Leads Snapshot (P16 Ryan / P12 Lauren):** Top 5 highest-priority open leads assigned to the signed-in user (`usePipeline` sorted by overdue → due today → oldest uncontacted), each row linking straight to `/admin/leads/:leadId` + a one-tap `tel:` button.
3. **Quick Actions Strip:** `New Booking` · `New Agreement` · `Register Staff` (48px buttons using existing modals — zero page hopping).
4. **Live Weekly Operations Card (Ops Hub Bridge):** Compact card summarizing what lives in **`ops.freshnestco.ca`** with direct deep links to the 4 key hubs (`Dashboard & Live board`, `This week's Schedule`, `Hours & Payroll`, `Billing & Invoicing`) so the two apps feel like one coherent office suite during Phases 1–2.
5. **This Month KPI Strip (3–4 accurate tiles):** Total bookings (exact aggregate), Open pipeline & conversion rate, Signed agreements this month — linked to `/admin/reports`.

### 4.4 Record Deep Links, Slide-Over Drawers & Alert Wiring (D4)

- **Reusable `AdminDetailDrawer` (`apps/customer/src/components/admin/ui/AdminDetailDrawer.tsx`):** Right-hand slide-over sheet on desktop (`max-w-2xl`, white surface, `border-l border-sand`) and full-screen modal on phones, reusing `useDialogBehavior` (focus trap, Escape-to-close, scroll lock) and `PHONE_STICKY_ACTIONS`.
- **URL-driven state:** Opening a lead, booking, or agreement navigates to `/admin/leads/:id`, `/admin/bookings/:id`, or `/admin/agreements/:id`; closing navigates back to the list while preserving filter query params. Direct URL navigation fetches the single document by ID (`getDoc`) if it is outside the currently loaded page!
- **Email & SMS Alert Wiring (`functions/`):** Update `functions/src/leadEmailTemplates.ts`, `functions/src/triggers/pipeline.ts`, and `functions/src/scheduled/leadDigest.ts` so office lead-assignment notifications and daily digests link directly to `https://www.freshnestco.ca/admin/leads/<bookingId>` (staff/contractor owners continue linking to `https://freshnest-fsm.web.app/leads/<bookingId>`).

### 4.5 Command Palette (`Ctrl/⌘-K`) & Search (Zero New Dependencies)

Built directly on existing `AdminDialog` + `useDialogBehavior` (no `cmdk` dependency needed per D3):
- **Phase A (Instant — client-only):** Jump to any authorized route (respecting `isOwner` for Team & Roles), jump to `ops.freshnestco.ca` hubs, trigger quick actions (`New booking`, `New agreement`, `Register staff`), toggle EN/FR, and filter already-loaded open leads (`usePipeline`) and active staff (`useStaff`).
- **Phase B (Follow-up if needed):** Lightweight office-only `searchAdminRecords` callable for historical bookings beyond the active window.

### 4.6 App-Density Visual Refresh (Strict `design-system.md` v3)

- **Tokens unchanged:** `warm-white` (`#fdfaf6`) canvas, `white` cards with `border-sand` (`#e8ddd0`), `slate-brand` (`#547788`) primary actions, `charcoal` (`#2c3a40`) text, `text-muted` (`#5f727c`) labels, `rounded` (4px) everywhere.
- **Typography scaled for work:** `font-display text-2xl font-bold` section titles (instead of `text-5xl`), `font-sub text-lg` card headings, `font-body text-base` (16px floor preserved everywhere — no `text-xs`/`text-sm` on user-facing body copy).
- **Motion discipline:** Remove `<AnimatePresence mode="wait">` 400ms tab-switch lag; use instant route swap (or `<=120ms` opacity fade gated by `prefers-reduced-motion`).
- **Unified `StatusBadge` component:** One shared bilingual component for consistent WCAG AA status chips across Leads, Bookings, Agreements, and Reviews.
- **Fix existing drift (`N5`, `N6`):** Replace `rounded-full` avatar and `text-sm` email in admin chrome, align `LEAD_COLORS` to exact `design-system.md` hexes, and point `apps/ops/src/components/AccountMenu.tsx` default `ADMIN_PORTAL_URL` to `https://www.freshnestco.ca/admin`.

---

## 5. Phased Implementation Roadmap (Recommended Epic Sequence)

| Slice | Scope | Estimated Size | Key Files & Notes |
|---|---|---|---|
| **Slice 0 — Correctness & Performance Hotfixes** *(ship immediately, zero visual risk)* | Fix `F12` (`getCountFromServer` booking aggregates), fix `F14` (`enabled: isAuthorized && active` on `useAdminAnalytics`), decouple `NewAgreementModal` from `AdminPage`'s 50-doc `bookingsState` (`N2`), wrap `listAgreements` in TanStack Query (`N4`), lazy-load all 13 tab components (`F13`), fix `AccountMenu.tsx` default URL (`N6`) | **S** (1–2 days) | Zero layout change; immediate bug fix + faster load |
| **Slice 1 — `ADR-023` (`lucide-react`) + Standalone `AdminLayout` & Grouped Sidebar / Bottom Nav** | Draft & accept `ADR-023` (`lucide-react` for `apps/customer` + `apps/fsm`); move `/admin/*` out of public `Layout`; build left sidebar (desktop/tablet), 5-item 48px phone bottom bar + "More" sheet, compact top bar + account menu; nested routes + `?tab=` redirects; remove 400ms `AnimatePresence` lag; fix `N5` drift; update `e2e-admin` harness (`N7`) | **M** (3–4 days) | Biggest UX leap; transforms `/admin` from website page to modern app |
| **Slice 2 — Live-First Admin Home ("Today") & Nav Badges** | Build `AdminHomePage` (Needs Attention queue incl. Won→Camelo unsynced leads, My Leads snapshot, Quick Actions, Ops Hub direct-links card, Month KPIs) + live sidebar/bottom-bar badge counts | **M** (3–4 days) | Directly delivers P12 "10-minute window" & P16 "my leads at a glance" |
| **Slice 3 — Record Deep Links, `AdminDetailDrawer` & Alert URLs** | Add `/admin/leads/:leadId`, `/admin/bookings/:bookingId`, `/admin/agreements/:id` with reusable slide-over `AdminDetailDrawer` (direct `getDoc` fallback); wire deep links into `functions/src/leadEmailTemplates.ts`, `triggers/pipeline.ts`, and `scheduled/leadDigest.ts` | **M** (2–3 days) | Closes F4; makes Ryan/Lauren alert SMS & emails one-tap actionable |
| **Slice 4 — Command Palette (`Ctrl/⌘-K`) & App-Density Polish** | Zero-dep keyboard command palette (routes, quick actions, Ops Hub jumps, loaded leads/staff search), shared `StatusBadge`, sticky table headers, consistent page headers across all sections | **S–M** (2–3 days) | Final polish pass; sets the standard for Phase 2–3 Ops Hub convergence |

---

## 6. Verification & Persona Acceptance Gates (for Phase A Epic `P3-E43`)

1. **P12 Lauren (Desktop — 10-minute check-in):** Opens `/admin` and sees — without clicking into any sub-page — overdue leads, Won leads not yet synced to Camelo, unsigned agreements, pending bookings (accurate even with >50 seeded bookings in emulator), and pending reviews. Confirms a pending booking or opens a lead in ≤ 2 clicks.
2. **P12 Lauren (390px iPhone):** Reaches Home, Leads, Bookings, Agreements, or any section under "More" in ≤ 2 taps via the 48px bottom bar; zero horizontal page overflow at 360px; zero public Navbar/Footer/Cookie banner/Install prompt.
3. **P16 Ryan (Manager — Deep Links & Role Boundary):** Clicking a link from a lead-assignment email opens `/admin/leads/:leadId` directly with that lead's drawer open; Home "My Leads" shows only Ryan's assigned leads; `Team & Roles` is absent from sidebar, "More" sheet, command palette, and direct `/admin/team` navigation redirects safely.
4. **P3 Margaret (WCAG 2.1 AA Floor):** All sidebar items, bottom-bar buttons, drawer actions, and palette options are `min-h-[48px]`, `text-base` (16px+) body text, ≥ 4.5:1 contrast, `rounded` (4px) Tailwind v3 tokens only, keyboard navigable, passing `@axe-core/playwright`.
5. **P1 Diane / P5 Sophie (Bilingual EN/FR & No Public Pricing):** 100% EN/FR parity for all new navigation groups, Home cards, badges, drawers, and palette commands; `noPricing.test.ts` stays green.
6. **Data & Performance:** With 120 bookings seeded in the emulator, Home and Bookings counters match exact Firestore counts (`getCountFromServer`); opening `/admin/settings` does not invoke `getAnalyticsKPIs` or subscribe to `bookings`; initial `/admin` bundle excludes `DispatchBoard` and Recharts chunks.

---

## 7. Next Step

To start building under the AGY 3-Phase Gate:
1. Open **Phase A** for **`P3-E43` (Admin Portal Modernization)** (`docs/projects/P3-E43.md` + 3-strategy `docs/plans/P3-E43_PLAN.md`) and draft **`ADR-023` (`lucide-react` icon library)**.
2. **Recommended quick-start:** Slice 0 (bug & performance hotfixes) can either ship as PR 1 of `P3-E43` or immediately as a standalone hotfix PR while `P3-E43` Phase A is reviewed.
