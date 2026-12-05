# Fresh Nest Co. — Unified `ops.freshnestco.ca` Architecture Review & Final Plan

**Date:** 2026-12-05 (Updated after cross-review)  
**Status:** Phase A — Ready for Final Sign-Off (companion to [ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md), [P3-E44.md](../projects/P3-E44.md), and [P3-E44_PLAN.md](../plans/P3-E44_PLAN.md))  
**Inputs:** [`app-structure-review-2026-12-05.md`](app-structure-review-2026-12-05.md), full codebase audit on `main` (`410d9b5`), `/grill-me` decisions, and Claude cross-review verification.  
**Personas Served:**
- **Public (`www.freshnestco.ca`):** P1 Diane, P2 Travis, P3 Margaret, P4 Kahnawà:ke, P5 Sophie, P6 Gallagher
- **Unified Ops Office Shell (`ops.freshnestco.ca`):** P12 Lauren (Owner), P16 Ryan (Manager)
- **Unified Ops Staff/Contractor Shell (`ops.freshnestco.ca/me/*`):** P7 Carla, P8 Jasmine, P9 Mike, P10 Ahmed, P11 Brenda, P13 Marcus, P14 Sylvie, P15 Daniel, plus `contractor` lead-owners (P3-E40)

---

## 1. Locked-In Design Decisions (Finalized After Cross-Review)

| # | Decision Area | Approved Choice |
|---|---|---|
| **D1** | **App Topology** | **2 web apps total:** `apps/customer` (`www.freshnestco.ca`) for public/customers + `apps/ops` (`ops.freshnestco.ca`) harmonizing **Admin + Ops + FSM** via strict role-gated lazy shells, retiring `freshnest-fsm.web.app`. |
| **D2** | **Frontend Host & Stack** | **`apps/ops` (Tailwind CSS v4)** permanently hosts `ops.freshnestco.ca`; joins root npm workspaces (`workspaces: ["apps/customer", "apps/ops", "packages/*"]`, `tailwindcss` declared per-app), turns on TypeScript `strict: true`, adds React Router v7 + `react-i18next` + `lucide-react` + `@freshnest/shared`. |
| **D3** | **`apps/customer` Tailwind v4 Timing** | **Deferred to its own separate follow-up project** — zero visual regression risk to the live public site during P3-E44 while still unifying root npm workspaces and retiring `apps/ops/package-lock.json`. |
| **D4** | **Unused Legacy Scheduling Screens** | **Delete now** (`DispatchBoard`, `PayRatesManager`, `ShiftBoardPage`, `MyJobsPage`, `JobPage`, `OfflineUploadProvider`, orphaned `AdminSectionNav`) — preserved in git history, rebuilt cleanly on the new Wave A/B data model later. Office gets one clean sidebar with **Camelo as the single live schedule/pay/billing source**. |
| **D5** | **Phase 1 Auth & Cleaners** | **Office (`owner`/`manager`) + Contractors/lead-owners (`My Leads` + `Profile`) only on `ops.freshnestco.ca` in Phase 1** via unified Firebase Auth (`syncMyRole`). **Deliberately remove** the unused Camelo 6-digit cleaner code sign-in UI from `apps/ops` (`SCHEDULE_STAFF="off"`). Regular cleaners stay 100% in the Camelo mobile app during Phase 1 and onboard **once** in Wave B. |
| **D6** | **Visual Theme & Bilingual Scope** | **One light-only Fresh Nest brand theme for Phase 1** (map Ops CSS variables to `docs/design-system.md` tokens, disable auto dark-mode switching, raise body font floor to `16px`). Admin, shared chrome, and all Staff/FSM screens stay **100% bilingual EN/FR**; the 15 Camelo Ops report views stay English-only in Phase 1 and become bilingual as rebuilt on native data in Wave C. |
| **D7** | **URLs, Safe Redirects & Cutover** | **Clean root paths** (`/today`, `/leads/:id`, `/bookings/:id`, `/schedule`, `/pay`, `/billing`, `/staff`, `/settings`, and `/me/leads` for Staff/Contractors) with `?view=*` redirects, **triple `/admin` redirects** on `www.freshnestco.ca` (Hosting + Workbox exclusion + in-app fallback), **self-unregistering SW** on `freshnest-fsm.web.app`, a **nightly Camelo data copy** starting in Wave A, and a **2-pay-week parity gate** before retiring Camelo. |

---

## 2. Review of `docs/reports/app-structure-review-2026-12-05.md`

### Where the Report Gets It Right
- **Core diagnosis is accurate:** The repo's layout reflects historical build order rather than user audiences. Having Admin buried inside `apps/customer` couples marketing SEO/pre-rendering (`F6`), public CSP, and customer deployments to internal office tooling, and forces Lauren & Ryan to bounce between two office portals.
- **Keep `functions-ops` untouched while payroll/billing depends on Camelo:** Zero disruption to live Camelo reads/writes during Phase 1 harmonization.
- **Repo hygiene (`2de72e8`):** Removing 57.8k lines of tracked `coverage/` and `codebase_export.md` was overdue and cleanly executed in PR #91.

### Where Our Plan Intentionally Diverges from the Report
1. **2 apps instead of 3:** With a rewritten **shell-only** service worker (`serviceWorker.ts`) and strict role-gated lazy loading (`OpsRoot`), contractors/staff never download office code or hit office APIs — giving one domain, one sign-in, one PWA install, and 2 CI web pipelines instead of 3.
2. **`apps/ops` (Tailwind v4) as the permanent host:** Rather than porting 15 working Ops views backward onto Tailwind v3, `apps/ops` joins root npm workspaces with per-app Tailwind versions, consumes `@freshnest/shared`, and adopts the Fresh Nest light-only brand tokens.

### Factual Corrections Found Against Current `main` (`410d9b5`)
1. **Phase 1 Ops Hub launch is already closed:** PR #89 streamlined the launch and **PR #90 (`c23f22e`) closed P3-E41 Phase 1 on 2026-12-05** (`ops.freshnestco.ca` live with `CAMELO_TOKEN` v2, `SCHEDULE_STAFF="off"`, `fnc-reports.web.app` shut down, `deploy-ops.yml` auto-deploying on `main`).
2. **Stale component citation:** Section 2 cites [`AdminSectionNav.tsx`](../../apps/customer/src/components/admin/AdminSectionNav.tsx), which P3-E43 replaced (unused dead code to be deleted in PR 4).
3. **ADR-005 citation:** [ADR-005](../decisions/ADR-005-multipage-architecture.md) only covers public SEO/booking routes and never mentions `/admin`. The new [ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) extends **ADR-022**, **ADR-001**, **ADR-013**, **ADR-019**, and **ADR-023**.

---

## 3. Verified Codebase Gaps Addressed by This Plan

Every technical gap surfaced during the codebase audit and cross-review was verified in source and assigned to an explicit PR:

| # | Verified Codebase Finding | Exact Source | Resolution in P3-E44 |
|---|---|---|---|
| **G1** | Ops offline cache precaches **every** built asset chunk, which would force contractor/staff phones to download all Admin/Recharts/Leaflet code | [`apps/ops/src/lib/serviceWorker.ts`](../../apps/ops/src/lib/serviceWorker.ts) (`line 18`) | **PR 1:** Rewrite `serviceWorker.ts` to shell-only precaching (HTML/manifest/icons only; lazy chunks fetched on demand per role). |
| **G2** | Ops PR previews do not set `VITE_FIRESTORE_DB_ID`, so moved Admin screens on preview channels would read/write live `(default)` production data | [`.github/workflows/firebase-preview.yml`](../../.github/workflows/firebase-preview.yml) (`lines 258-264`) | **PR 1:** Add `VITE_FIRESTORE_DB_ID: freshnest-dev` to the `ops` preview build job (matching `customer`/`fsm`). |
| **G3** | `apps/ops` does not enable TypeScript `strict: true` | [`apps/ops/tsconfig.app.json`](../../apps/ops/tsconfig.app.json) | **PR 1:** Enable `"strict": true` and fix all strictness issues across the 15 Camelo views before moving FSM/Admin in. |
| **G4** | Admin imports shared customer-site modules (`firebase/{firestore,agreements,gallery}`, `bookingSchema`, `utils`) used by public pages too | `apps/customer/src/lib/*` | **PR 4:** Extract shared helpers/types/converters to `packages/shared` first; move Admin-only helpers (`camelo.ts`, `imageProcessing.ts`, `checklistTasks.ts`) to `apps/ops`. |
| **G5** | Customer site Workbox SW intercepts `/admin/*` before Firebase Hosting redirects fire for installed/cached users | [`apps/customer/vite.config.ts`](../../apps/customer/vite.config.ts) (`lines 16-26`) | **PR 4:** Triple redirect: Hosting redirect + `navigateFallbackDenylist: [/^\/admin/]` + in-app `<AdminRedirect />`. |
| **G6** | A blanket redirect on `freshnest-fsm.web.app` (including `/sw.js`) would strand installed FSM PWAs on the old bundle | `apps/fsm/vite.config.ts` (retired in PR 3; replaced by [`hosting/fsm-redirect/sw.js`](../../hosting/fsm-redirect/sw.js)) | **PR 3:** Deploy a self-unregistering SW + redirect HTML (excluding `/sw.js` from redirects) for an 8-week grace period before shutdown. |
| **G7** | Ops still contains a Camelo 6-digit cleaner code sign-in flow gated by `SCHEDULE_STAFF="off"` | `apps/ops/src/components/{SignInGate,useEditor}.tsx` | **PR 2:** Deliberately remove the Camelo 6-digit code UI when unifying on Firebase Auth (cleaners stay in Camelo app until Wave B). |
| **G8** | Ops auto-switches to dark mode (`prefers-color-scheme: dark`) with Fraunces/Jost while Admin is light-only with Fresh Nest tokens | [`apps/ops/src/index.css`](../../apps/ops/src/index.css) (`lines 35-57`) | **PR 1:** Map Ops CSS variables to `docs/design-system.md` Fresh Nest brand values, light-only for Phase 1, with `16px` body floor. |

---

## 4. Target Architecture

```mermaid
flowchart LR
  subgraph Public["www.freshnestco.ca (apps/customer — Tailwind v3)"]
    Mkt["Marketing, Services, Locations, Quote Flow"]
    Cust["Customer Portal (/account) & /agreement/:token"]
    Redir["Triple /admin/* Redirect -> ops.freshnestco.ca/*"]
  end

  subgraph Ops["ops.freshnestco.ca (apps/ops — Unified PWA, Tailwind v4, Light Fresh Nest Theme)"]
    Gate["OpsRoot: Firebase Auth + syncMyRole (Shell-Only SW Precache)"]
    subgraph OfficeShell["Office Shell (Lazy — Owner / Manager)"]
      Home["Unified Today + Live Board + Ctrl/Cmd-K"]
      CRM["Sales & CRM (Leads+Camelo Bridge, Bookings, Agreements, Feedback)"]
      CameloUI["Camelo Ops (Schedule, Hours & Pay, Billing) — Phase 1"]
      AdminUI["People, Checklists, Reviews, Gallery, Reports, Settings, Team, Audit"]
    end
    subgraph StaffShell["Staff Shell (Lazy — Bilingual EN/FR)"]
      MeLive["Phase 1: /me/leads + /me/profile (Contractors & Lead-Owners)"]
      MeFuture["Wave B: /me/week, Shift Board, Clock-In, Geo Photos"]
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
| `/`, `/today` | Office (`owner`, `manager`) | Merged Admin `Today` + Ops `Dashboard` (PR 5) | Live |
| `/live` | Office | Ops `Live Board` (Camelo GPS/clock-ins) | Live (Camelo) |
| `/leads`, `/leads/:leadId` | Office | Admin `Leads` + `P3-E42` Camelo Bridge + Drawer | Live |
| `/bookings`, `/bookings/:bookingId` | Office | Admin `Bookings` + Drawer | Live |
| `/agreements`, `/agreements/:id` | Office | Admin `Agreements` + Drawer | Live |
| `/schedule` *(Day & team, Cleaner, Client, Patterns & routes)* | Office | Ops `Schedule` (Camelo) | Live (Camelo) |
| `/pay` *(Timesheets review, Sched vs actual, Payroll hours, Punctuality)* | Office | Ops `Hours & Pay` (Camelo) | Live (Camelo) |
| `/billing` *(Client time, To invoice, Prices)* | Office | Ops `Billing` (Camelo) | Live (Camelo) |
| `/feedback` | Office | Ops `Client Feedback` | Live |
| `/reports` | Office | Admin Sales & Booking Analytics | Live |
| `/staff`, `/checklists`, `/reviews`, `/gallery`, `/settings`, `/audit` | Office | Admin Portal | Live |
| `/team` | Office (**Owner only**) | Admin `Team & Roles` | Live |
| `/me/leads`, `/me/leads/:id`, `/me/profile` | Staff (`contractor`, `staff`, `supervisor`) | Migrated `apps/fsm` (EN/FR) | Live |
| `/admin/*`, `?view=*` | Redirects | Compatibility layer | Maps legacy bookmarks & links |

---

## 5. Phase 1 Execution Plan — 6-PR Sequence (Camelo Stays Live)

> [!IMPORTANT]
> **AGY Governance Gate:** No application code is edited until **PR 0** (PR #92 — [ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) + [P3-E44_PLAN.md](../plans/P3-E44_PLAN.md)) is approved.

1. **PR 0 — Governance (`PR #92`):** ADR-024 (Proposed), `P3-E44.md`, `P3-E44_PLAN.md`, `ACTIVE_CYCLE.md`.
2. **PR 1 — Ops Groundwork:** Accept ADR-024; enable TypeScript `strict: true` in `apps/ops` and fix strictness across the 15 views; rewrite `apps/ops/src/lib/serviceWorker.ts` to shell-only precaching; set `VITE_FIRESTORE_DB_ID: freshnest-dev` on `firebase-preview.yml`'s `ops` preview job; join `apps/ops` into root npm workspaces (per-app `tailwindcss`, delete `apps/ops/package-lock.json`, wire `@freshnest/shared`, fix `websocket-driver` root audit advisory); unify `apps/ops/src/index.css` onto one light-only Fresh Nest brand theme with `16px` body floor; update `CLAUDE.md` & `docs/design-system.md`.
3. **PR 2 — Unified Sign-In & Office Shell:** Add React Router v7, `react-i18next`, `lucide-react`, `@sentry/react`, Firestore/Functions client; build `OpsRoot` + unified Firebase Auth `/login` (`syncMyRole`), deliberately removing the Camelo 6-digit cleaner code UI; build `OfficeShell` mounting the 15 Camelo views at `/live`, `/schedule`, `/pay`, `/billing`, `/feedback` + `?view=*` redirects; update `firebase.json` `freshnest-ops` CSP.
4. **PR 3 — Move FSM Staff Screens First & Retire `apps/fsm`:** Migrate `MyLeadsPage`, `LeadPage`, `ProfilePage` + `StaffAuthProvider` + EN/FR i18n into `apps/ops` under `/me/*` (deleting unused `ShiftBoardPage`, `MyJobsPage`, `JobPage`, `OfflineUploadProvider`); verify shell-only SW + zero office chunks/APIs on contractor phones; update `functions/src/lib/leadRouting.ts` (`FSM_BASE_URL`); deploy self-unregistering SW + redirect to `freshnest-fsm.web.app` (excluding `/sw.js`), then remove `apps/fsm/`.
5. **PR 4 — Extract Shared Libs & Move Admin Portal As-Is:** Extract shared customer/admin helpers (`firestore`, `agreements`, `gallery`, `bookingSchema`, `utils`) to `packages/shared`; move Admin pages, components, hooks, EN/FR i18n keys, and `e2e-admin` into `apps/ops` at clean root URLs (deleting unused `DispatchBoard`, `PayRatesManager`, `AdminSectionNav`); strip `/admin` from `apps/customer` with triple redirect (Hosting + Workbox `navigateFallbackDenylist` + in-app `<AdminRedirect />`); update `functions/src/lib/leadRouting.ts` (`ADMIN_BASE_URL`).
6. **PR 5 — Merge `Today` Home + Unified `Ctrl/⌘-K` Command Palette:** Combine Admin `Today` + Ops `Dashboard` into one `/today` landing page and extend `Ctrl/⌘-K` across CRM and Camelo Ops hubs.
7. **PR 6 — CI/CD Cleanup, Live Verification & Phase 1 Close:** Simplify GitHub Actions for 2 web apps, run live production smoke checks, update `ACTIVE_CYCLE.md`, `HANDOFF.md`, `user-guide/`, and write `P3-E44-close-YYYY-MM-DD.md`.

---

## 6. Future Project Roadmap — Eliminating Camelo Inside `ops.freshnestco.ca`

1. **Wave A — Foundation, Single Source of Truth & Nightly Camelo Mirror:**
   - Start a **nightly snapshot/copy of Camelo data** so Wave C's final parity comparison has months of historical ground truth.
   - `W0-6` (`applyScheduleChange` with `rev` concurrency), close overdue `F18` & `F21`, `W1-1`/`W1-2` (unified `clients` & `sites` + integer-cent rates replacing `scheduleClientRates`), `W1-3`/`W1-4` (availability, blocked windows for P9/P13, 2:30 pm caregiver limit for P14, ODSP/OSAP safe-to-earn caps for P7/P13, transit & Cornwall Island bridge buffers for P8/P15).
2. **Wave B — Native Scheduling & Single Cleaner Onboarding:**
   - Build native multi-cleaner Dispatch, recurring series, Shift Board + office assign, and bilingual EN/FR cleaner experience inside `ops.freshnestco.ca/me/*` (`My Week`, GPS clock-in `timeEvents`, mandatory timestamped geo-tagged photos with offline upload queue, icon-first P10 Ahmed, French P11 Brenda / P14 Sylvie, day-before SMS).
   - Cleaners onboard **once** onto `ops.freshnestco.ca` via Firebase Auth.
3. **Wave C — Native Timekeeping, Report Cutover & Camelo Shutdown:**
   - Office timesheet review (`W3-1`–`W3-10`); switch the 15 Ops reports one by one from Camelo (`functions-ops`) to Fresh Nest Firestore data (adding EN/FR `t()` keys as each report moves) while keeping `apps/ops/src/lib/*` calculation math.
   - Pass the **2-consecutive-matching-pay-week parity gate** (backed by months of Wave A nightly history), then delete `functions-ops/`, retire `P3-E42`, revoke `CAMELO_TOKEN`, and cancel Camelo.
4. **Separate Follow-Up Project:** Upgrade `apps/customer` from Tailwind CSS v3.4 to Tailwind CSS v4 cleanly on its own schedule.

---

## 7. Persona Verification Matrix

| Persona | Phase C Acceptance Gate |
|---|---|
| **P1 Diane / P5 Sophie** | Customer site (`www.freshnestco.ca`) stays on untouched Tailwind v3, 100% EN/FR, zero pricing leaked (`noPricing.test.ts`), smaller bundle after Admin extraction. |
| **P3 Margaret** | 16px body text floor (`text-base`), 48px tap targets, WCAG 2.1 AA contrast (`@axe-core/playwright` = 0 critical/serious) across both `www.freshnestco.ca` and light-only `ops.freshnestco.ca`. |
| **P12 Lauren (Owner)** | Single sign-in at `ops.freshnestco.ca` reaches unified Today, Leads (+ Camelo bridge), Bookings, Agreements, live Camelo Schedule/Pay/Billing, Settings, and Team & Roles in one consistent light theme; zero duplicate tabs. |
| **P16 Ryan (Manager)** | Full office access including Camelo Pay/Billing; `Team & Roles` hidden across Sidebar, More sheet, Command Palette, and guarded on `/team`; lead alerts deep-link to `ops.freshnestco.ca/leads/:id`. |
| **Contractors / P11 Brenda / P14 Sylvie** | Sign in at `ops.freshnestco.ca` → `/me/leads` in EN/FR; shell-only SW precache + zero office chunks or `/api/*` office calls; cleaners remain undisturbed on Camelo until Wave B. |
