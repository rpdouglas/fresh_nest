---
epic: P3-E44
title: Unified ops.freshnestco.ca App (Admin + Ops + FSM Harmonization & Whole-Repo Tailwind v4) — Plan
strategy: Strategy 2 (Recommended — Pending Approval)
status: Phase A — Awaiting Human Approval
---

# P3-E44 PLAN — Unified `ops.freshnestco.ca` App & Whole-Repo Tailwind v4

**Phase A written:** 2026-12-05 · **Status:** ⬜ Awaiting Human Approval (ADR-024 + Strategy selection)
**Spec:** [`../projects/P3-E44.md`](../projects/P3-E44.md) · **ADR:** [`../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md`](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) (Proposed)
**Inputs:** [`../reports/app-structure-review-2026-12-05.md`](../reports/app-structure-review-2026-12-05.md) · [`../reports/P3-E41-close-2026-12-05.md`](../reports/P3-E41-close-2026-12-05.md)

---

## Personas Served
- **P12 Lauren Arsenault (Owner, primary):** One internal domain (`ops.freshnestco.ca`), unified `Today` home, zero duplicate tabs, live Camelo Schedule/Pay/Billing alongside CRM & Governance.
- **P16 Ryan (Manager, primary):** Direct `ops.freshnestco.ca/leads/:leadId` deep links from alerts, full office access with Owner-only `/team` isolation.
- **Contractors & Lead-Owners (`P3-E40`):** Unified Firebase Auth login routing to lightweight bilingual `/me/leads` + `/me/profile` without downloading office bundles.
- **P7–P11, P13–P15 (Cleaners):** Uninterrupted on Camelo in Phase 1; Staff shell ready behind `VITE_NATIVE_SCHEDULING=false` for single onboarding in the Camelo-replacement project.
- **P1–P6 (Public Customers):** Leaner `www.freshnestco.ca` with zero Admin code/i18n bloat, full WCAG 2.1 AA / 16px / 48px compliance, and unblocked `F6` pre-render.

## Schema & Compliance Audit (Common to All Strategies)
- **Zero Firestore schema changes, zero new collections, zero `firestore.rules` / `storage.rules` / `firestore.indexes.json` changes.** All CRM, governance, staff/lead, and §17 `schedule*` collections already exist and are enforced in production.
- **Privacy & Compliance ([`COMPLIANCE.md`](../COMPLIANCE.md)):**
  - Extracting `/admin` out of `apps/customer` eliminates any shared origin/CSP/bundle coupling between public marketing analytics (GA4) and internal PII screens.
  - `freshnest-ops` (`ops.freshnestco.ca`) retains `X-Robots-Tag: noindex`, `HSTS`, `X-Frame-Options: DENY`, and updates its CSP explicitly for Firebase Auth, Firestore, Functions callables, Storage uploads, App Check, and Google Fonts.
  - Zero client PII is placed in URLs, `localStorage`, or `sessionStorage` (only opaque Firestore document IDs in `/leads/:leadId`, `/bookings/:bookingId`, `/agreements/:id`, `/me/leads/:id`).
  - Address minimization for non-office lead owners (`extractLeadArea` in `functions/src/lib/leadRouting.ts`) remains enforced server-side.
- **Backend Camelo Stability:** `functions-ops/` (`scheduleApi`, 18 `/api/*` routes, 93 tests) is untouched throughout Phase 1.

---

## Strategy 1 — Minimal Strangler (3 Apps, Keep Tailwind v3 in `apps/customer` & `apps/fsm`)

Follows [`app-structure-review-2026-12-05.md`](../reports/app-structure-review-2026-12-05.md) literally: extract Admin from `apps/customer` into a new `apps/admin` (Tailwind v3, `admin.freshnestco.ca`), leave `apps/fsm` (`freshnest-fsm.web.app`) separate, and leave `apps/ops` (`ops.freshnestco.ca`, Tailwind v4, isolated lockfile) untouched until Phase 3 rewrites every Ops report onto Tailwind v3.

- **Files changed:**
  - New `apps/admin/*` workspace + new Firebase Hosting target `freshnest-admin` + `firebase.json` + `.firebaserc`
  - `apps/customer/src/App.tsx`, `apps/customer/src/components/admin/*` (moved), `apps/customer/src/pages/admin/*` (moved), `apps/customer/src/i18n/locales/{en,fr}.json`
  - `functions/src/lib/leadRouting.ts` (`ADMIN_BASE_URL` → `admin.freshnestco.ca`)
  - `.github/workflows/{firebase-preview,firebase-deploy}.yml`
- **Persona impact:** Separates Admin from public `www.freshnestco.ca`, but **does not** unify the two office portals for P12 Lauren & P16 Ryan during Phase 1 (they still jump between `admin.freshnestco.ca` and `ops.freshnestco.ca`), and maintains 3 internal/external apps + 2 CSS stacks for months.
- **Risks:** Lowest short-term CSS migration risk, but contradicts the owner's `/grill-me` decisions (D1–D3) for a single `ops.freshnestco.ca` internal app and unified Tailwind v4 monorepo.
- **Size:** M (2–3 PRs), followed by a second full merge migration later.

---

## Strategy 2 — Owner-Aligned 5-PR Harmonization (2 Apps, Whole-Repo Tailwind v4, Unified `ops.freshnestco.ca`) ★ Recommended

Executes all 7 locked `/grill-me` decisions and [ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) in five clean, independently verifiable PRs — preserving 100% of live Camelo backend & calculation logic untouched while retiring the Tailwind v3/v4 split and `apps/fsm` cleanly.

### PR 1 — Whole-Repo Tailwind CSS v4 Upgrade & Unified Root Workspaces
- Accept [ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md); update `CLAUDE.md` and `docs/design-system.md` (v3.0 — Tailwind v4 `@theme` syntax preserving all Fresh Nest tokens, 16px body floor, `rounded` 4px rule).
- Upgrade `apps/customer` (and `apps/fsm` transiently until PR 4) from Tailwind v3.4 to Tailwind v4 (`@tailwindcss/vite`, `@import 'tailwindcss'`, `@theme` mapping every token from `tailwind.config.js`); delete `tailwind.config.js`, `postcss.config.js`, `autoprefixer`.
- Move `apps/ops` into root `package.json` `workspaces` (`["apps/customer", "apps/ops", "apps/fsm", "packages/*"]`), align Vite/Vitest/TypeScript versions, remove `apps/ops/package-lock.json`, wire `@freshnest/shared` into `apps/ops`, and fix the pre-existing `websocket-driver` root `npm audit` advisory.
- **Files changed:** `package.json`, `package-lock.json`, `apps/customer/{package.json,vite.config.ts,src/index.css}` (remove `tailwind.config.js`, `postcss.config.js`), `apps/fsm/{package.json,vite.config.ts,src/index.css}`, `apps/ops/package.json` (delete `apps/ops/package-lock.json`), `CLAUDE.md`, `docs/design-system.md`.
- **Verification:** `apps/customer` 187 unit tests + Playwright E2E + `@axe-core/playwright` + manual preview visual spot-check; `apps/fsm` 60 tests; `apps/ops` 302 tests + pretend-Camelo E2E; `npm audit --omit=dev --audit-level=high` = 0 critical/high.

### PR 2 — Unified Shell, Router, Auth & i18n Inside `apps/ops`
- Add `react-router-dom` v7, `react-i18next` (EN/FR), `lucide-react`, `@sentry/react`, and Firestore/Functions client (`VITE_FIRESTORE_DB_ID`) to `apps/ops`.
- Add Fresh Nest brand `@theme` tokens into `apps/ops/src/index.css` alongside existing `--surface`/`--nest-teal`/`.frozen-grid`/`.stack-on-phone` rules, raising base body font size to `16px` (`text-base`, P3 Margaret).
- Build role-gated **`OpsRoot`**:
  - Unified `/login` (Google Sign-In for Office + Email/Password & Magic Link for Staff/Contractors, self-healing via `syncMyRole`).
  - Lazy **`OfficeShell`** (`owner`/`manager`): grouped sidebar (Today · Sales & Clients · Operations [Camelo] · People & Website · Administration), 48px phone bottom bar + More sheet, top bar with EN/FR toggle, and `Ctrl/⌘-K` command palette.
  - Mount the 15 existing Camelo views cleanly at `/live`, `/schedule`, `/pay`, `/billing`, `/feedback` (retaining `?view=*` compatibility redirects and all `apps/ops/src/lib/*` logic verbatim).
  - Lazy **`StaffShell`** placeholder (`/me/*`) for PR 4.
- Update `firebase.json` `freshnest-ops` CSP headers for Firebase callables, Storage, App Check, and Google Fonts; keep PWA `sw.js` precache scoped to the lightweight app shell only.
- **Files changed:** `apps/ops/src/{Root.tsx,App.tsx,index.css,main.tsx,lib/firebase.ts}`, `apps/ops/src/i18n/*`, `apps/ops/src/components/layout/*`, `apps/ops/vite.config.ts`, `firebase.json`, `apps/ops/e2e/*`.
- **Verification:** All 302 `apps/ops` unit tests + pretend-Camelo Playwright E2E + `?view=*` redirect tests; `functions-ops` untouched.

### PR 3 — Migrate Admin Portal from `apps/customer` to `apps/ops`
- Move `apps/customer/src/pages/admin/*`, `apps/customer/src/components/admin/*` (removing orphaned `AdminSectionNav.tsx`), admin hooks, admin EN/FR i18n keys, and `apps/customer/e2e-admin/` into `apps/ops`.
- Wire clean root routes (`/today`, `/leads/:leadId`, `/bookings/:bookingId`, `/agreements/:id`, `/reviews`, `/gallery`, `/reports`, `/checklists`, `/staff`, `/team` [Owner-only], `/settings`, `/audit`) and `/admin/*` compatibility redirects inside `apps/ops`.
- Merge Admin `Today` (Needs Attention, Won→Camelo queue, My Leads, Quick Actions) with Ops `Dashboard` status into one unified `/today` screen.
- Hide legacy `DispatchBoard` (`/dispatch`) and `PayRatesManager` (`/pay-rates`) behind `VITE_NATIVE_SCHEDULING=false`.
- Remove all `/admin` routes, components, hooks, and admin i18n keys from `apps/customer`; add Firebase Hosting redirects on `freshnest-prod` and `freshnest-dev` (`/admin` and `/admin/**` → `https://ops.freshnestco.ca/...`).
- **Files changed:** `apps/customer/src/{App.tsx,pages/admin/*,components/admin/*,i18n/locales/{en,fr}.json}` (removals), `apps/ops/src/{pages/admin/*,components/admin/*,i18n/locales/{en,fr}.json,e2e-admin/*}`, `firebase.json`.
- **Verification:** `apps/customer` builds smaller with `noPricing.test.ts` + customer E2E green; `e2e-admin` (17 tests + axe + Manager isolation) green on `apps/ops`; `Brand_Auditor`, `Linguistic_Auditor`, `Data_Steward`, `Security_Auditor` PASS.

### PR 4 — Migrate FSM into `apps/ops` Staff Shell & Retire `apps/fsm`
- Move `apps/fsm` pages, hooks, `StaffAuthProvider`, `OfflineUploadProvider`, and EN/FR i18n keys into `apps/ops` under `/me/*`:
  - **Live in Phase 1:** `/me/leads`, `/me/leads/:id`, `/me/profile` (bilingual EN/FR, icon-first, 48px targets — serving `contractor` & staff lead-owners).
  - **Flagged (`VITE_NATIVE_SCHEDULING=false`):** `/me/week`, `/me/shifts`, `/me/jobs`, `/me/jobs/:id`.
- Verify strict bundle & network isolation: signing in as `contractor` downloads zero office chunks (`recharts`, `leaflet`, office views) and triggers zero `/api/*` office calls.
- Update `functions/src/lib/leadRouting.ts` (`buildLeadUrl`) and `functions/test/leads.test.ts` to emit `https://ops.freshnestco.ca/leads/<id>` (office) and `https://ops.freshnestco.ca/me/leads/<id>` (staff/contractor).
- Configure `freshnest-fsm` Hosting site with a static SW-unregistering 301 redirect (`https://freshnest-fsm.web.app/**` → `https://ops.freshnestco.ca/me/...`) for an 8-week grace period, then remove `apps/fsm/` from `package.json` workspaces and repo.
- **Files changed:** `apps/ops/src/{pages/staff/*,components/staff/*,context/*,hooks/*,i18n/*}`, `apps/fsm/*` (removed after redirect config), `functions/src/lib/leadRouting.ts`, `functions/test/leads.test.ts`, `firebase.json`, `package.json`.
- **Verification:** Migrated 60+ FSM unit tests, `functions/` lead-routing tests, and emulator E2E (`contractor` isolation + FR UI + deep links) green.

### PR 5 — CI/CD Simplification, Live Verification & Phase 1 Close
- Simplify `.github/workflows/{firebase-preview,firebase-deploy,deploy-ops,security-audit}.yml` for the 2-app monorepo (`customer` + `ops`, removing obsolete `fsm` jobs and isolated `apps/ops` install/audit duplication).
- Verify live production smoke checks (`www.freshnestco.ca`, `/admin` redirect, `ops.freshnestco.ca` Owner/Manager/Contractor flows, live Camelo `/api/health`, `freshnest-fsm.web.app` redirect).
- Update `docs/ACTIVE_CYCLE.md`, `docs/HANDOFF.md`, `user-guide/{admin-guide,staff-guide}.md`, and write `docs/reports/P3-E44-close-YYYY-MM-DD.md`.

- **Persona impact:** Delivers 100% of P12 Lauren's, P16 Ryan's, Contractor, P3 Margaret's, and P1–P6 goals in clean, reviewable slices with zero disruption to live Camelo payroll/invoicing or cleaners.
- **Risks:** Moderate scope across Tailwind v4 upgrade (PR 1) and Admin move (PR 3); mitigated by isolating Tailwind v4 in its own zero-feature-change PR first, keeping `functions-ops` and `apps/ops/src/lib/*` untouched, running all 500+ unit tests + 3 Playwright E2E suites, and keeping URL compatibility redirects.
- **Size:** XL (5 PRs).

---

## Strategy 3 — Single Big-Bang Rewrite (Harmonize + Replace Camelo Simultaneously)

Combine the 2-app Tailwind v4 harmonization with building native scheduling (`W2`), native timekeeping (`W3`), cleaner onboarding, and deleting `functions-ops` / Camelo in one programme before cutting over `ops.freshnestco.ca`.

- **Files changed:** Everything in Strategy 2 plus new Firestore schemas (`clients`, `sites`, `timeEvents`, `schedulingConfig`), `firestore.rules` overhauls, native dispatch/payroll/invoicing rewrites, and `functions-ops` deletion.
- **Persona impact:** Delays unifying the office portals and cleaning up `apps/customer` by months; high risk of payroll/invoicing regressions and simultaneous cleaner + office disruption.
- **Risks:** Unacceptable blast radius; violates ADR-022's incremental cutover discipline and the owner's requirement to keep Camelo running in Phase 1.
- **Size:** XXL (multi-month).

---

## Strategy Comparison

| Dimension | Strategy 1 (3 Apps, v3 Strangler) | Strategy 2 (2 Apps, Whole-Repo v4, 5 PRs) ★ | Strategy 3 (Big-Bang + Camelo Replacement) |
|---|---|---|---|
| One internal app (`ops.freshnestco.ca`) | No (2–3 internal apps) | **Yes** | Yes (delayed months) |
| Whole-repo Tailwind v4 / 1 web lockfile | No (keeps v3/v4 split) | **Yes (PR 1)** | Yes |
| Live Camelo untouched in Phase 1 | Yes | **Yes** | No (high payroll risk) |
| Zero duplicate office tabs in Phase 1 | No | **Yes (`VITE_NATIVE_SCHEDULING=false`)** | Yes |
| Cleaners undisturbed until native cutover | Yes | **Yes (single future onboarding)** | No |
| Reviewable, low-risk PR slicing | Medium | **High (5 isolated PRs)** | Low |

---

## Future Project Handoff — Eliminating Camelo Inside `ops.freshnestco.ca` (Post-P3-E44)

After P3-E44 closes, Camelo is eliminated inside the same `ops.freshnestco.ca` app across three waves (each gets its own AGY Phase A spec/plan):
1. **Wave A — Foundation & Single Source of Truth:** `W0-6` (`applyScheduleChange` with `rev` concurrency), close overdue `F18` & `F21`, `W1-1`/`W1-2` (unified `clients` & `sites` + integer-cent client rates replacing `scheduleClientRates`), `W1-3`/`W1-4` (availability, blocked windows for P9/P13, 2:30 pm limit for P14, ODSP/OSAP safe-to-earn caps for P7/P13, transit & Cornwall Island bridge buffers for P8/P15).
2. **Wave B — Native Scheduling & Single Cleaner Onboarding:** Evolve flagged `/dispatch`, `/me/week`, `/me/shifts`, `/me/jobs/:id` behind `VITE_NATIVE_SCHEDULING` — multi-cleaner recurring dispatch, Shift Board + office assign, bilingual EN/FR GPS clock-in (`timeEvents`) + mandatory timestamped geo-tagged visit photos (`P11` Brenda, `P10` Ahmed icon-first, `P14` Sylvie day-before SMS). Cleaners onboard **once** onto `ops.freshnestco.ca` via Firebase Auth.
3. **Wave C — Native Timekeeping, Report Cutover & Camelo Shutdown:** Office timesheet review (`W3-1`–`W3-10`); switch the 15 Ops reports one-by-one from Camelo (`functions-ops`) to native Fresh Nest Firestore queries (adding EN/FR `t()` keys to each report as switched) while keeping `apps/ops/src/lib/*` calculation engines; pass the **2-consecutive-matching-pay-week parity gate**; delete `functions-ops/`, retire `P3-E42`, revoke `CAMELO_TOKEN`, and cancel Camelo.
