# Fresh Nest Co. — Unified `ops.freshnestco.ca` Architecture Review & Final Plan

**Date:** 2026-12-05  
**Status:** Phase A — Ready for Cross-Review & Owner Sign-Off (companion to [ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md), [P3-E44.md](../projects/P3-E44.md), and [P3-E44_PLAN.md](../plans/P3-E44_PLAN.md))  
**Inputs:** [`app-structure-review-2026-12-05.md`](app-structure-review-2026-12-05.md), full codebase audit on `main` (`410d9b5`), and 7 resolved design decisions from `/grill-me`.  
**Personas Served:**
- **Public (`www.freshnestco.ca`):** P1 Diane, P2 Travis, P3 Margaret, P4 Kahnawà:ke, P5 Sophie, P6 Gallagher
- **Unified Ops Office Shell (`ops.freshnestco.ca`):** P12 Lauren (Owner), P16 Ryan (Manager)
- **Unified Ops Staff/Contractor Shell (`ops.freshnestco.ca/me/*`):** P7 Carla, P8 Jasmine, P9 Mike, P10 Ahmed, P11 Brenda, P13 Marcus, P14 Sylvie, P15 Daniel, plus `contractor` lead-owners (P3-E40)

---

## 1. Locked-In Design Decisions (from `/grill-me`)

| # | Decision Area | Approved Choice |
|---|---|---|
| **D1** | **App Topology** | **2 web apps total:** `apps/customer` (`www.freshnestco.ca`) for public/customers + `apps/ops` (`ops.freshnestco.ca`) harmonizing **Admin + Ops + FSM** via strict role-gated lazy shells, retiring `freshnest-fsm.web.app`. |
| **D2** | **Frontend Host & Stack** | **`apps/ops` (Tailwind CSS v4)** hosts `ops.freshnestco.ca`; add React Router v7, `react-i18next`, `lucide-react`, and `@freshnest/shared`; convert Admin & FSM into Tailwind v4. Requires [ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) superseding [ADR-001](../decisions/ADR-001-tailwind-v3.md). |
| **D3** | **Monorepo Workspace Scope** | **Upgrade the whole monorepo (including `apps/customer`) to Tailwind v4** and bring `apps/ops` into root npm workspaces (`workspaces: ["apps/customer", "apps/ops", "packages/*"]`) — one lockfile, one design-token `@theme`, zero v3/v4 split. |
| **D4** | **Phase 1 Duplicate Screens** | **Hide legacy unused Fresh Nest scheduling screens** (`DispatchBoard`, `PayRatesManager`, `ShiftBoardPage`, `MyJobsPage`, `JobPage`) behind `VITE_NATIVE_SCHEDULING=false` during Phase 1. Office gets one unified Home & sidebar with **Camelo as the single live schedule/pay/billing source**. |
| **D5** | **Phase 1 Auth & Cleaners** | **Office (`owner`/`manager`) + Contractors/lead-owners (`My Leads` + `Profile`) only on `ops.freshnestco.ca` in Phase 1** via unified Firebase Auth (`syncMyRole`). Regular cleaners stay 100% in the Camelo mobile app during Phase 1 (`SCHEDULE_STAFF="off"`) and onboard **once** onto `ops.freshnestco.ca` when the Camelo-replacement project launches. |
| **D6** | **Bilingual (EN/FR) Scope** | **Admin, shared nav/shell, and all Staff/FSM screens stay 100% bilingual EN/FR** (`react-i18next`, split cleanly out of `apps/customer`). The **15 Camelo Ops report views stay English-only in Phase 1** and become bilingual as they are rebuilt on native Fresh Nest data. |
| **D7** | **URLs & Camelo Cutover** | **Clean root paths** on `ops.freshnestco.ca` (`/today`, `/leads/:id`, `/bookings/:id`, `/schedule`, `/pay`, `/billing`, `/staff`, `/settings`, and `/me/leads` for Staff/Contractors) with compatibility redirects from `/admin/*` and `?view=*`. Future Camelo retirement uses a **2-matching-pay-week parity gate** followed by single cleaner onboarding onto native Fresh Nest scheduling + clock-in. |

---

## 2. Review of `docs/reports/app-structure-review-2026-12-05.md`

### Where the Report Gets It Right
- **Core diagnosis is accurate:** The repo's layout reflects historical build order rather than user audiences. Having Admin buried inside `apps/customer` couples marketing SEO/pre-rendering (`F6`), public CSP, and customer deployments to internal office tooling, and forces Lauren & Ryan to bounce between two office portals.
- **Keep `functions-ops` untouched while payroll/billing depends on Camelo:** Zero disruption to live Camelo reads/writes during Phase 1 harmonization.
- **Repo hygiene (`2de72e8`):** Removing 57.8k lines of tracked `coverage/` and `codebase_export.md` was overdue and cleanly executed in PR #91.

### Where Our Plan Intentionally Diverges from the Report
1. **2 apps instead of 3:** The report warned against folding `apps/fsm` into the office app because cleaners need offline uploads, bilingual EN/FR, 48px targets, and a tiny phone bundle. However, [`apps/ops/src/Root.tsx`](../../apps/ops/src/Root.tsx) already demonstrates **role-gated lazy loading** (office bundles and APIs are never fetched for non-office roles), and both `apps/ops` and `apps/fsm` are already installable PWAs. Keeping one internal URL (`ops.freshnestco.ca`) with strict role-isolated lazy shells and shell-only PWA precaching delivers a simpler UX (one domain, one sign-in, one PWA install, seamless hybrid lead-owner roles) without bloating cleaner phones.
2. **Whole-repo Tailwind v4 convergence instead of staying on v3:** Rather than porting 15 working Ops views backward onto Tailwind v3 while maintaining an isolated lockfile for months, upgrading the whole monorepo to Tailwind v4 eliminates the v3/v4 split immediately, unlocks clean root workspace hoisting for `@freshnest/shared`, and lets `apps/ops` host Admin + FSM directly.

### Factual Corrections Found Against Current `main` (`410d9b5`)
1. **Phase 1 Ops Hub launch is already closed:** Section 4.1 still refers to waiting on *"the one-pay-period pay gate (HANDOFF H11)"*. PR #89 streamlined the launch and **PR #90 (`c23f22e`) closed P3-E41 Phase 1 on 2026-12-05**: `ops.freshnestco.ca` is live with `CAMELO_TOKEN` v2, `SCHEDULE_STAFF="off"`, `fnc-reports.web.app` is shut down (404), and `deploy-ops.yml` auto-deploys on `main`.
2. **Stale component citation:** Section 2 cites [`AdminSectionNav.tsx`](../../apps/customer/src/components/admin/AdminSectionNav.tsx), which P3-E43 replaced (it is now unused dead code kept only by `adminUi.test.tsx`). Live cross-links are in `AdminSidebar`, `AdminMoreSheet`, `AdminCommandPalette`, `OpsHubBridgeCard`, and `DispatchBoard`.
3. **ADR-005 citation:** Section 5 states splitting Admin *"partly reverses ADR-005"*. [ADR-005](../decisions/ADR-005-multipage-architecture.md) only covers public SEO/booking routes and never mentions `/admin`. The new ADR actually supersedes **ADR-001** (Tailwind v3 → v4) and extends **ADR-022** (Ops Hub unification), plus updates CI/hosting scope in **ADR-013** and **ADR-019**.

---

## 3. Full Current-State Codebase Audit

### App & Backend Inventory (as of `410d9b5`)

| Surface | Path & Hosting Target | Stack & Key Libs | Scope Today | Tests / Gates |
|---|---|---|---|---|
| **Public Site + Customer Portal** | `apps/customer` → `freshnest-prod` (`www.freshnestco.ca`) | React 19, TS 6, Vite 8, **Tailwind v3.4**, Router v7, i18next (EN/FR), RHF+Zod, Framer Motion, Stripe, App Check | Marketing, 5 locations, 6 services, 3-step quote flow, `/agreement/:token`, `/account/*` | 34 Vitest files (187 tests), Playwright E2E (29 tests) |
| **Admin Portal** *(nested inside `apps/customer`)* | `apps/customer/src/pages/admin/*` → `/admin/*` | Same as `apps/customer` + `lucide-react` (ADR-023), `recharts`, TanStack Query | 13 pages (`Today`, `Leads` + Camelo bridge, `Bookings`, `Agreements`, `Reviews`, `Gallery`, `Reports`, `Dispatch`, `Staff`, `Checklists`, `Pay Rates`, `Settings`, `Team`, `Audit`), `Ctrl/⌘-K` palette, slide-over drawers | Covered in customer Vitest + 17 Playwright `e2e-admin` tests |
| **Staff FSM PWA** | `apps/fsm` → `freshnest-fsm` (`freshnest-fsm.web.app`) | React 19, TS 6, Vite 8, **Tailwind v3.4**, Router v7, i18next (EN/FR), `vite-plugin-pwa`, IndexedDB offline uploads | 7 pages (`Login`, `Dashboard` placeholder, `ShiftBoard`, `MyJobs`, `Job`, `MyLeads`, `Lead`, `Profile`). **Live today:** `MyLeads` + `Profile` (P3-E40). | 11 Vitest files (60 tests) |
| **Operations Hub** | `apps/ops` → `freshnest-ops` (`ops.freshnestco.ca`) | React 19, TS 7, Vite 8, **Tailwind v4**, `oxlint`, TanStack Query, Leaflet, custom `sw.js`, **isolated lockfile** | 15 Camelo views across 5 hubs (`Home`: Dashboard/Live; `Schedule`: Day&Team/Cleaner/Client/MyWeek/Patterns&Routes; `Hours & Pay`: Review/SchedVsActual/Payroll/Punctuality; `Billing`: ClientTime/Invoicing/Prices; `Clients`: Feedback) | 33 Vitest files (**302 tests**), pretend-Camelo Playwright E2E |
| **Default Cloud Functions** | `functions/` (`codebase: "default"`) | Node 22, Firebase Admin, Resend, Twilio, Stripe, `pdf-lib`, Camelo bridge (`P3-E42`), synced `packages/shared` | Bookings, leads, agreements, staff/RBAC (`syncMyRole`), settings, audit triggers, backups, reminders, reviews, `buildLeadUrl` | 22 Vitest files |
| **Ops Cloud Functions** | `functions-ops/` (`codebase: "ops"`, `scheduleApi`) | Node 22, Firebase Admin 14, Zod, **isolated lockfile** | 18 `/api/*` endpoints proxied via `firebase.json` talking to Camelo + 11 `schedule*` Firestore collections + `gs://freshnest-aa51e-schedule-photos` | **93 tests** + emulator Firestore tests |
| **Shared Package** | `packages/shared` | TypeScript domain logic & types | Roles, money/time (ADR-020), scheduling, eligibility, pipeline, agreements, Camelo bridge, audit | Consumed by `apps/customer`, `apps/fsm`, `functions/` (**not yet `apps/ops`**) |

### Key Technical Findings from the Audit
1. **Clean backend separation helps us hugely:** `functions-ops` (`scheduleApi`) is already behind `/api/*` rewrites on `freshnest-ops` (`ops.freshnestco.ca`) in [`firebase.json`](../../firebase.json). Moving Admin & FSM into `apps/ops` requires **zero changes to `functions-ops`** — live Camelo payroll, timesheets, schedules, and invoicing stay completely untouched.
2. **Design token reconciliation needed during Tailwind v4 unification:**
   - [`apps/customer/tailwind.config.js`](../../apps/customer/tailwind.config.js) uses Fresh Nest brand tokens (`slate-brand` `#547788`, `cream` `#f7f3ee`, `warm-white` `#fdfaf6`, `sand` `#e8ddd0`, `charcoal` `#2c3a40`, `Cormorant Garamond` / `Marcellus` / `DM Sans`, `rounded` 4px, 16px body floor).
   - [`apps/ops/src/index.css`](../../apps/ops/src/index.css) uses FNC 0023 CSS variables (`--surface`, `--ink`, `--nest-teal`, `Fraunces` / `Jost` / `Caveat`, `font-size: 15px`, dark mode, `.frozen-grid`, `.stack-on-phone`).
   - **Solution:** Put the Fresh Nest brand `@theme` tokens into a shared CSS preset (or per-app `@theme`) alongside `apps/ops`'s existing `--surface`/`--nest-teal` variables so all 15 Camelo views keep rendering without regression while Admin & FSM components drop in cleanly — and bump `apps/ops` base body font size from `15px` to `16px` for Margaret P3 WCAG AA compliance.
3. **Deep-link & Auth touchpoints to coordinate:**
   - [`functions/src/lib/leadRouting.ts`](../../functions/src/lib/leadRouting.ts) hardcodes `DEFAULT_ADMIN_BASE_URL = 'https://www.freshnestco.ca'` (`/admin/leads/<id>`) and `DEFAULT_FSM_BASE_URL = 'https://freshnest-fsm.web.app'` (`/leads/<id>`). Both update to `https://ops.freshnestco.ca` (`/leads/<id>` for office, `/me/leads/<id>` for staff/contractors).
   - [`firebase.json`](../../firebase.json) `freshnest-ops` CSP is currently `Report-Only` and does not yet include `firebasestorage.googleapis.com` / `*.cloudfunctions.net` / `fonts.googleapis.com` / `recaptcha.google.com` needed by Admin & FSM (gallery uploads, Firebase callables, App Check). CSP must be updated and validated before cutover.
   - [`apps/customer/src/i18n/index.ts`](../../apps/customer/src/i18n/index.ts) loads 1,735 EN/FR keys mixing public marketing copy and Admin UI copy; splitting Admin keys out shrinks the public customer bundle and keeps `noPricing.test.ts` cleanly scoped to public copy.
   - **Pre-existing CI blocker:** Root `package-lock.json` currently fails `npm audit --omit=dev --audit-level=high` on `websocket-driver@0.7.5` (`firebase@12.19.0 → @firebase/database → faye-websocket`). We should resolve this in PR 1 while unifying lockfiles.

---

## 4. Target Architecture

```mermaid
flowchart LR
  subgraph Public["www.freshnestco.ca (apps/customer)"]
    Mkt["Marketing, Services, Locations, Quote Flow"]
    Cust["Customer Portal (/account) & /agreement/:token"]
    Redir["301 Redirect: /admin/* -> ops.freshnestco.ca/*"]
  end

  subgraph Ops["ops.freshnestco.ca (apps/ops — Unified Internal PWA, Tailwind v4)"]
    Gate["OpsRoot: Firebase Auth + syncMyRole"]
    subgraph OfficeShell["Office Shell (Lazy — Owner / Manager)"]
      Home["Unified Today + Live Board"]
      CRM["Sales & CRM (Leads+Camelo Bridge, Bookings, Agreements, Feedback)"]
      CameloUI["Camelo Ops (Schedule, Hours & Pay, Billing) — Phase 1"]
      AdminUI["People, Reviews, Gallery, Checklists, Settings, Team, Audit"]
      NativeFlag["Native Dispatch & Pay Rates (VITE_NATIVE_SCHEDULING=false)"]
    end
    subgraph StaffShell["Staff Shell (Lazy — Bilingual EN/FR)"]
      MeLive["Phase 1: My Leads + Profile (Contractors & Lead-Owners)"]
      MeFuture["Future (Flagged): My Week, Shift Board, Clock-In, Geo Photos"]
    end
  end

  subgraph Backend["freshnest-aa51e Backend"]
    FnDef["functions/ (default codebase — Firestore, Resend, Twilio, P3-E42 Camelo Bridge)"]
    FnOps["functions-ops/ (ops codebase — /api/* scheduleApi -> Camelo + schedule*)"]
    FS["Firestore + Storage (default & freshnest-dev)"]
  end

  Gate -->|"owner / manager"| OfficeShell
  Gate -->|"contractor / staff / supervisor"| StaffShell
  Public --> FnDef
  OfficeShell --> FnDef
  OfficeShell --> FnOps
  StaffShell --> FnDef
  FnDef --> FS
  FnOps --> FS
```

### Clean URL Map on `ops.freshnestco.ca`

| Route | Shell & Allowed Roles | Source | Phase 1 Status |
|---|---|---|---|
| `/login` | Public gate (Google Sign-In + Email/Password/Magic Link) | Unified Auth | Live |
| `/`, `/today` | Office (`owner`, `manager`) | Merged Admin `Today` + Ops `Dashboard` summary | Live |
| `/live` | Office | Ops `Live Board` (Camelo GPS/clock-ins) | Live (Camelo) |
| `/leads`, `/leads/:leadId` | Office | Admin `Leads` + `P3-E42` Camelo Bridge + Drawer | Live |
| `/bookings`, `/bookings/:bookingId` | Office | Admin `Bookings` + Drawer | Live |
| `/agreements`, `/agreements/:id` | Office | Admin `Agreements` + Drawer | Live |
| `/schedule` *(tabs: Day & team, Cleaner, Client, Patterns & routes)* | Office | Ops `Schedule` (Camelo) | Live (Camelo) |
| `/pay` *(tabs: Timesheets review, Scheduled vs actual, Payroll hours, Punctuality)* | Office | Ops `Hours & Pay` (Camelo) | Live (Camelo) |
| `/billing` *(tabs: Client time, To invoice, Prices)* | Office | Ops `Billing` (Camelo) | Live (Camelo) |
| `/feedback` | Office | Ops `Client Feedback` | Live |
| `/reports` | Office | Admin Sales & Booking Analytics | Live |
| `/staff`, `/checklists`, `/reviews`, `/gallery`, `/settings`, `/audit` | Office | Admin Portal | Live |
| `/team` | Office (**Owner only**) | Admin `Team & Roles` | Live |
| `/dispatch`, `/pay-rates` | Office | Legacy Fresh Nest FSM | **Hidden (`VITE_NATIVE_SCHEDULING=false`)** |
| `/me/leads`, `/me/leads/:id`, `/me/profile` | Staff (`contractor`, `staff`, `supervisor`) | Migrated `apps/fsm` (EN/FR) | Live |
| `/me/week`, `/me/shifts`, `/me/jobs`, `/me/jobs/:id` | Staff (`staff`, `supervisor`) | Native FSM + Offline Photo Uploads | **Hidden (`VITE_NATIVE_SCHEDULING=false`)** |
| `/admin/*`, `?view=*` | Redirects | Compatibility layer | Maps legacy bookmarks & links seamlessly |

### Unified Office Navigation (Single Grouped Sidebar + Mobile Bottom Bar)
No duplicate tabs — Lauren & Ryan see one clear structure:
1. **Today** (`/today`, `/live` Live Board)
2. **Sales & Clients** (`/leads`, `/bookings`, `/agreements`, `/feedback`)
3. **Operations (Camelo)** (`/schedule`, `/pay`, `/billing`)
4. **People & Website** (`/staff`, `/checklists`, `/reviews`, `/gallery`, `/reports`)
5. **Administration** (`/settings`, `/team` [Owner-only], `/audit`)

`Ctrl/⌘-K` Command Palette spans **all** office destinations (CRM records + Camelo Schedule/Pay/Billing hubs + quick actions).

---

## 5. Phase 1 Execution Plan — Harmonize onto `ops.freshnestco.ca` (Camelo Stays Live)

> [!IMPORTANT]
> **AGY Governance Gate:** No application code is edited until **PR 0** ([ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) + [P3-E44_PLAN.md](../plans/P3-E44_PLAN.md)) is signed off. Every PR runs full builds, lints, unit tests, and E2E suites for every touched surface.

### PR 0 — Governance, ADR-024 & Phase A Spec *(Open as PR #92)*
- [`docs/decisions/ADR-024-unified-ops-app-and-tailwind-v4.md`](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) (Proposed → Accepted on owner sign-off).
- [`docs/projects/P3-E44.md`](../projects/P3-E44.md) and [`docs/plans/P3-E44_PLAN.md`](../plans/P3-E44_PLAN.md) (3 strategies + schema/persona audit).
- Register `P3-E44` in [`docs/ACTIVE_CYCLE.md`](../ACTIVE_CYCLE.md).
- *(Keep `CLAUDE.md` and `docs/design-system.md` on Tailwind v3 until PR 1 actually lands Tailwind v4.)*

### PR 1 — Whole-Repo Tailwind v4 Upgrade & Unified Root Workspaces
- Accept ADR-024; update `CLAUDE.md` and `docs/design-system.md` (v3.0 — Tailwind v4 `@theme` syntax preserving all Fresh Nest tokens, 16px floor, `rounded` 4px rule).
- Upgrade `apps/customer` (and `apps/fsm` transiently until PR 4) from Tailwind v3.4 to Tailwind v4 (`@tailwindcss/vite`, `@import "tailwindcss"`, `@theme`), removing `tailwind.config.js`, `postcss.config.js`, `autoprefixer`.
- Move `apps/ops` into root `package.json` `workspaces` (`["apps/customer", "apps/ops", "apps/fsm", "packages/*"]`), align TypeScript/Vite/Vitest versions, delete `apps/ops/package-lock.json`, resolve the pre-existing `websocket-driver` root `npm audit` advisory, and wire `@freshnest/shared` into `apps/ops`.
- **Verification:** `apps/customer` visual/a11y/E2E + 187 unit tests, `apps/fsm` 60 tests, `apps/ops` 302 tests + pretend-Camelo E2E, `npm audit --omit=dev --audit-level=high` = 0 critical/high. Zero user-visible UI changes yet.

### PR 2 — Unified Shell, Router, Auth & i18n Inside `apps/ops`
- Add `react-router-dom` v7, `react-i18next` (EN/FR), `lucide-react`, `@sentry/react`, and Firestore/Functions client (`VITE_FIRESTORE_DB_ID`) into `apps/ops`.
- Add Fresh Nest brand `@theme` tokens into `apps/ops/src/index.css` alongside existing `--surface`/`--nest-teal` variables (zero visual break on Camelo reports), and raise `body` font-size floor to `16px`.
- Build role-gated **`OpsRoot`**:
  - Unified `/login` (Google Sign-In for Office + Email/Password & Magic Link for Staff/Contractors, reconciled via `syncMyRole`).
  - Lazy-loaded **`OfficeShell`** (`owner`/`manager` — new grouped sidebar + mobile bottom bar + `Ctrl/⌘-K` palette) wrapping the 15 existing Camelo views at `/schedule`, `/pay`, `/billing`, `/live`, `/feedback`, with compatibility redirects for all `?view=*` URLs.
  - Lazy-loaded **`StaffShell`** placeholder ready for PR 4.
- Update `firebase.json` `freshnest-ops` CSP headers to allow Firebase callables, Storage, App Check, and Google Fonts, and ensure PWA `sw.js` precaches only the lightweight shell (not heavy office chunks).
- **Verification:** All 302 `apps/ops` unit tests + pretend-Camelo Playwright E2E pass (updating URL assertions where needed while testing `?view=*` compatibility redirects); live `functions-ops` untouched.

### PR 3 — Move Admin Portal out of `apps/customer` into `apps/ops`
- Migrate `apps/customer/src/pages/admin/*`, `apps/customer/src/components/admin/*` (dropping orphaned `AdminSectionNav.tsx`), admin hooks, admin EN/FR i18n keys, and `e2e-admin` Playwright suite into `apps/ops`.
- Unify **Today** (`/today`): combine Admin's `NeedsAttentionCard` (Overdue leads, Won→Camelo sync queue, unsigned Agreements, Pending Bookings, Pending Reviews) + `MyLeadsCard` + Ops's Camelo `Dashboard` alerts into one cohesive landing screen.
- Gate `DispatchBoard` (`/dispatch`) and `PayRatesManager` (`/pay-rates`) behind `VITE_NATIVE_SCHEDULING=false`.
- Strip all `/admin` routes, chunks, hooks, and admin i18n keys from `apps/customer`; add Firebase Hosting redirects on `freshnest-prod` / `freshnest-dev` (`/admin` and `/admin/**` → `https://ops.freshnestco.ca/...`).
- **Verification:** `apps/customer` bundle size shrinks measurably; `noPricing.test.ts` + customer E2E pass; `e2e-admin` passes on `apps/ops`; `Brand_Auditor`, `Linguistic_Auditor`, `Data_Steward`, `Security_Auditor` all pass.

### PR 4 — Move FSM into `apps/ops` Staff Shell & Retire `apps/fsm`
- Migrate `apps/fsm` pages, hooks, EN/FR i18n keys, `StaffAuthProvider`, and `OfflineUploadProvider` into `apps/ops` under `/me/*`:
  - **Live in Phase 1:** `/me/leads`, `/me/leads/:id`, `/me/profile` (bilingual EN/FR, icon-first, 48px targets — serving `contractor` & staff lead-owners).
  - **Flagged (`VITE_NATIVE_SCHEDULING=false`):** `/me/week`, `/me/shifts`, `/me/jobs`, `/me/jobs/:id`.
- Verify **strict bundle isolation**: signing in as a `contractor`/`staff` downloads zero office routes, zero `recharts`, zero `leaflet`, and triggers zero `/api/*` office requests.
- Update [`functions/src/lib/leadRouting.ts`](../../functions/src/lib/leadRouting.ts) (`buildLeadUrl`) and tests to emit `https://ops.freshnestco.ca/leads/<id>` (office) and `https://ops.freshnestco.ca/me/leads/<id>` (staff/contractor).
- Replace `freshnest-fsm` Hosting deploy with a clean 301 redirect (`https://freshnest-fsm.web.app/**` → `https://ops.freshnestco.ca/me/...`, unregistering old SW) for an 8-week grace period, then remove `apps/fsm/` from the repo.
- **Verification:** All migrated FSM unit tests (60+), `functions/` lead-routing tests, and emulator E2E (including `contractor` isolation & bilingual FR checks) pass.

### PR 5 — CI/CD Simplification, Security Verification & Phase 1 Close
- Simplify `.github/workflows/firebase-preview.yml`, `firebase-deploy.yml`, `deploy-ops.yml`, and `security-audit.yml` for the 2-app monorepo (`customer` + `ops`, removing `fsm` jobs and the redundant isolated `apps/ops` audit/install paths).
- Run live smoke tests on `www.freshnestco.ca` (incl. `/admin` redirect) and `ops.freshnestco.ca` (Owner, Manager, Contractor roles + live Camelo reports + `/api/health`).
- Update `docs/ACTIVE_CYCLE.md`, `docs/HANDOFF.md`, `user-guide/admin-guide.md`, `user-guide/staff-guide.md`, and write `docs/reports/P3-E44-close-YYYY-MM-DD.md`.

---

## 6. Future Project Roadmap — Eliminating Camelo Inside `ops.freshnestco.ca`

Once Phase 1 harmonization is live and stable, Camelo is replaced **inside the exact same `ops.freshnestco.ca` app** in three sequential waves (no new app, no new domain, no re-onboarding cleaners twice):

### Wave A — Data Foundation & Operational Guards (Backend + Office UI)
- **`W0-6`:** Server-checked schedule mutation path (`applyScheduleChange` with optimistic `rev` concurrency) + close overdue `F18` (`lastChange` audit stamp required) & `F21` (E2E PR check ADR).
- **`W1-1` & `W1-2` (Unified Client & Site Model):** Single `clients` & `sites` collections (linked by `cameloClientId` during transition), migrating `scheduleClientRates` onto client records (in integer `…Cents` per ADR-020).
- **`W1-3` & `W1-4` (Staff Availability & Protection Rules):** Self-managed blocked windows (P9 Mike — hidden, not greyed; P13 Marcus), 2:30 pm caregiver hard limit (P14 Sylvie), ODSP/OSAP Safe-to-Earn caps (P7 Carla, P13 Marcus), and transit / Cornwall Island bridge commute buffers (P8 Jasmine, P15 Daniel).

### Wave B — Native Scheduling & Single Cleaner Onboarding
- Build native scheduling core (`W2-1`–`W2-8`) behind `VITE_NATIVE_SCHEDULING`: multi-cleaner Dispatch Board, recurring visit series, drag/assign + Shift Board open-claim with travel-time & eligibility validation, and day-before bilingual SMS reminders (P14 Sylvie).
- Build native bilingual EN/FR cleaner field experience inside `ops.freshnestco.ca/me/*`:
  - `My Week` + `Shift Board` + `Job Detail` (icon-first for P10 Ahmed, 48px targets, French for P11 Brenda & P14 Sylvie).
  - Native GPS clock-in/out (`timeEvents`) + mandatory timestamped, geo-tagged before/after visit photos with offline IndexedDB upload queue.
- **Shadow run & single cleaner onboarding:** Onboard cleaners **once** onto `ops.freshnestco.ca` via Firebase Auth when native scheduling + clock-in is ready for live parallel run.

### Wave C — Native Timekeeping, Report Cutover & Camelo Shutdown
- Build office timesheet approval & exception review (`W3-1`–`W3-10`) on native `timeEvents`.
- Re-point the 15 Ops reports **one by one** from `functions-ops` (Camelo) to native Fresh Nest Firestore queries — adding bilingual EN/FR `t()` keys to each report as it is switched, while keeping `apps/ops/src/lib/*` payroll/overtime/invoicing math intact:
  1. Live Board & Schedule (`Day & team`, `Cleaner`, `Client`, `Patterns & routes`)
  2. Timesheet Review, Scheduled vs. Actual & Punctuality
  3. Payroll Hours & Client Time / Invoicing
- **Cutover Gate (ADR-022):** Run nightly parity checks until **2 consecutive pay weeks match Camelo** (hours, overtime, pay totals, invoice totals).
- **Retire Camelo:** Delete `functions-ops/` (`scheduleApi`), remove `P3-E42` Camelo bridge callables, revoke `CAMELO_TOKEN` from Secret Manager, archive/clean legacy `schedule*` collections, and cancel the Camelo subscription. Result: **2 apps, 1 Tailwind v4 stack, 1 Cloud Functions codebase, zero Camelo dependency.**

---

## 7. Persona Verification Gates & Top Risks

### Persona Acceptance Matrix (Phase 1 Harmonization)
| Persona | Gate |
|---|---|
| **P1 Diane / P5 Sophie** | Customer site (`www.freshnestco.ca`) 100% EN/FR, zero pricing leaked (`noPricing.test.ts`), smaller bundle after Admin extraction. |
| **P3 Margaret** | 16px body text floor (`text-base`), 48px tap targets, WCAG 2.1 AA contrast (`@axe-core/playwright` = 0 critical/serious) across both `www.freshnestco.ca` and `ops.freshnestco.ca`. |
| **P12 Lauren (Owner)** | Single sign-in at `ops.freshnestco.ca` reaches unified Today, Leads (+ Camelo bridge), Bookings, Agreements, live Camelo Schedule/Pay/Billing, Settings, and Team & Roles; zero duplicate tabs. |
| **P16 Ryan (Manager)** | Full office access including Camelo Pay/Billing; `Team & Roles` hidden across Sidebar, More sheet, Command Palette, and guarded on `/team`; email/SMS lead alerts deep-link to `ops.freshnestco.ca/leads/:id`. |
| **Contractors / P11 Brenda / P14 Sylvie** | Sign in at `ops.freshnestco.ca` → `/me/leads` in EN/FR; zero office chunks or `/api/*` office data accessible; cleaners remain undisturbed on Camelo until Wave B. |

### Key Risks & Mitigations
| Risk | Mitigation |
|---|---|
| **Tailwind v4 upgrade subtle style drift on `apps/customer`** | Run full Playwright E2E + `@axe-core/playwright` + manual spot-check of Home, Quote flow, Services, Locations, and `/agreement/:token` on the Firebase preview channel in PR 1 before merging. |
| **Disrupting live Camelo payroll/invoicing** | `functions-ops` (`scheduleApi`) and `apps/ops/src/lib/*` calculation engines are **not rewritten** in Phase 1; all 302 ops web tests + 93 ops functions tests + pretend-Camelo E2E run on every PR. |
| **CSP / Firebase Auth domain blocks after moving Admin/FSM** | `ops.freshnestco.ca` is already an authorized Auth domain (from PR #90); test Google Sign-In, magic-link sign-in, gallery Storage upload, and callable App Check on `ops` preview channel in PR 2–3. |
| **Broken bookmarks or emailed lead links** | Keep `/admin/*` redirects on `www.freshnestco.ca`, `?view=*` redirects on `ops.freshnestco.ca`, and 8-week redirects on `freshnest-fsm.web.app`. |
