---
epic: P3-E44
title: Unified ops.freshnestco.ca App (Admin + Ops + FSM Harmonization) — Plan
strategy: Strategy 2 (Recommended — Updated After Cross-Review, Pending Approval)
status: Phase A — Awaiting Human Approval
---

# P3-E44 PLAN — Unified `ops.freshnestco.ca` App (Admin + Ops + FSM Harmonization)

**Phase A updated:** 2026-12-05 · **Status:** ⬜ Awaiting Human Approval (ADR-024 + Strategy 2 sign-off)
**Spec:** [`../projects/P3-E44.md`](../projects/P3-E44.md) · **ADR:** [`../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md`](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) (Proposed)
**Inputs:** [`../reports/app-structure-review-2026-12-05.md`](../reports/app-structure-review-2026-12-05.md) · [`../reports/unified-ops-app-plan-2026-12-05.md`](../reports/unified-ops-app-plan-2026-12-05.md) · [`../reports/P3-E41-close-2026-12-05.md`](../reports/P3-E41-close-2026-12-05.md)

---

## Personas Served
- **P12 Lauren Arsenault (Owner, primary):** One internal domain (`ops.freshnestco.ca`), one cohesive light-only Fresh Nest theme, unified `Today` home, zero duplicate tabs, live Camelo Schedule/Pay/Billing alongside CRM & Governance.
- **P16 Ryan (Manager, primary):** Direct `ops.freshnestco.ca/leads/:leadId` deep links from alerts, full office access with Owner-only `/team` isolation.
- **Contractors & Lead-Owners (`P3-E40`):** Unified Firebase Auth login routing to lightweight bilingual `/me/leads` + `/me/profile` with shell-only PWA precache (never downloading office bundles).
- **P7–P11, P13–P15 (Cleaners):** Uninterrupted on Camelo in Phase 1; Staff shell proven in PR 3 and ready for single onboarding in Wave B.
- **P1–P6 (Public Customers):** Untouched Tailwind v3 styling on `www.freshnestco.ca`, leaner bundle with zero Admin code/i18n bloat, full WCAG 2.1 AA / 16px / 48px compliance, and unblocked `F6` pre-render.

## Schema & Compliance Audit (Common to All Strategies)
- **Zero Firestore schema changes, zero new collections, zero `firestore.rules` / `storage.rules` / `firestore.indexes.json` changes.** All CRM, governance, staff/lead, and §17 `schedule*` collections already exist and are enforced in production.
- **Preview DB & Privacy Safety ([`COMPLIANCE.md`](../COMPLIANCE.md)):**
  - Setting `VITE_FIRESTORE_DB_ID: freshnest-dev` on `firebase-preview.yml`'s `ops` preview job guarantees PR previews of moved Admin/FSM screens **never** read or write production `(default)` PII.
  - Extracting `/admin` out of `apps/customer` removes any shared origin/CSP/bundle coupling between public marketing analytics (GA4) and internal PII screens.
  - `freshnest-ops` (`ops.freshnestco.ca`) retains `X-Robots-Tag: noindex`, `HSTS`, `X-Frame-Options: DENY`, and updates CSP explicitly for Firebase Auth, Firestore, Functions callables, Storage uploads, App Check, and Google Fonts.
  - Zero client PII is placed in URLs, `localStorage`, or `sessionStorage` (only opaque Firestore document IDs in `/leads/:leadId`, `/bookings/:bookingId`, `/agreements/:id`, `/me/leads/:id`).
  - Address minimization for non-office lead owners (`extractLeadArea` in `functions/src/lib/leadRouting.ts`) remains enforced server-side.
- **Backend Camelo Stability:** `functions-ops/` (`scheduleApi`, 18 `/api/*` routes, 93 tests) is untouched throughout Phase 1.

---

## Strategy 1 — Minimal Strangler (3 Apps, Keep `apps/ops` Isolated Outside Workspaces)

Follows [`app-structure-review-2026-12-05.md`](../reports/app-structure-review-2026-12-05.md) literally: extract Admin from `apps/customer` into a new `apps/admin` (Tailwind v3, `admin.freshnestco.ca`), leave `apps/fsm` (`freshnest-fsm.web.app`) separate, and leave `apps/ops` (`ops.freshnestco.ca`, Tailwind v4, isolated lockfile) untouched until Phase 3 rewrites every Ops report onto Tailwind v3.

- **Files changed:**
  - New `apps/admin/*` workspace + new Firebase Hosting target `freshnest-admin` + `firebase.json` + `.firebaserc`
  - `apps/customer/src/{App.tsx,components/admin/*,pages/admin/*,i18n/locales/{en,fr}.json}`
  - `functions/src/lib/leadRouting.ts` (`ADMIN_BASE_URL` → `admin.freshnestco.ca`)
  - `.github/workflows/{firebase-preview,firebase-deploy}.yml`
- **Persona impact:** Separates Admin from public `www.freshnestco.ca`, but **does not** unify the two office portals for P12 Lauren & P16 Ryan during Phase 1 (they still jump between `admin.freshnestco.ca` and `ops.freshnestco.ca`), and maintains 3 internal/external apps + isolated Ops lockfile for months.
- **Risks:** Lowest short-term CSS risk, but contradicts the owner's locked decisions for a single `ops.freshnestco.ca` internal app and forces a second full merge migration later.
- **Size:** M (2–3 PRs), followed by a second merge later.

---

## Strategy 2 — Owner-Aligned 6-PR Harmonization (2 Apps, `apps/ops` Groundwork First, FSM Before Admin, Public v3 Untouched) ★ Recommended

Executes all locked `/grill-me` and cross-review decisions under [ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) in six clean, low-risk, independently verifiable PRs — preserving 100% of live Camelo backend & calculation logic, leaving `apps/customer`'s Tailwind v3 styling untouched (deferring its Tailwind v4 upgrade to a separate project), and resolving every technical gap before moving code.

### PR 1 — Ops Groundwork (Strict TS, Shell-Only SW, Dev-DB Previews, Root Workspaces & Unified Light Theme)
- Accept [ADR-024](../decisions/ADR-024-unified-ops-app-and-tailwind-v4.md); update `CLAUDE.md` and `docs/design-system.md` (documenting permanent Tailwind v4 for `apps/ops` inside root workspaces with Fresh Nest brand tokens, while `apps/customer` stays Tailwind v3 until its own upgrade project).
- **TypeScript strictness:** Enable `"strict": true` in `apps/ops/tsconfig.app.json` and fix all strictness issues across the 15 Camelo views.
- **Shell-only PWA precache:** Rewrite `apps/ops/src/lib/serviceWorker.ts` (and its unit tests) so `install` precaches **only** the lightweight app shell, manifest, and icons — never every built `assets/*` chunk — so contractor/staff phones never download office code.
- **Dev-DB PR previews:** Add `VITE_FIRESTORE_DB_ID: freshnest-dev` to the `ops` preview build job in `.github/workflows/firebase-preview.yml` so PR previews never touch production `(default)` data.
- **Root npm workspaces:** Bring `apps/ops` into root `package.json` `workspaces` (`["apps/customer", "apps/ops", "apps/fsm", "packages/*"]`), declare `tailwindcss` per-app (`^3.4.19` in `apps/customer`/`apps/fsm`, `^4.3.3` in `apps/ops`, removing hoisted `tailwindcss` from root `devDependencies`), remove `apps/ops/package-lock.json`, wire `@freshnest/shared` into `apps/ops`, and fix the pre-existing `websocket-driver` root `npm audit` advisory.
- **One light-only Fresh Nest brand theme:** Map `apps/ops/src/index.css` CSS custom properties (`--surface`, `--surface-raised`, `--ink`, `--ink-muted`, `--nest-teal`, `--hairline`, etc.) to `docs/design-system.md` Fresh Nest brand values, disable `@media (prefers-color-scheme: dark)` auto-switching for Phase 1, and raise `body` font-size floor from `15px` to `16px` (`text-base`, P3 Margaret) while keeping `.frozen-grid` and `.stack-on-phone` intact.
- **Files changed:** `package.json`, `package-lock.json`, `apps/customer/package.json`, `apps/fsm/package.json`, `apps/ops/{package.json,tsconfig.app.json,src/index.css,src/lib/serviceWorker.ts,src/lib/serviceWorker.test.ts}` + strict TS fixes in `apps/ops/src/**` (delete `apps/ops/package-lock.json`), `.github/workflows/firebase-preview.yml`, `CLAUDE.md`, `docs/design-system.md`.
- **Verification:** `apps/ops` `tsc -b` (`strict: true`) + 302 unit tests + pretend-Camelo Playwright E2E; `apps/customer` 187 unit tests + build; `apps/fsm` 60 tests + build; `npm audit --omit=dev --audit-level=high` = 0 critical/high. Zero public-site visual changes.

### PR 2 — Unified Firebase Auth Sign-In & Office Shell Inside `apps/ops`
- Add `react-router-dom` v7, `react-i18next` (EN/FR), `lucide-react`, `@sentry/react`, and Firestore/Functions client (`VITE_FIRESTORE_DB_ID`) into `apps/ops`.
- Build role-gated **`OpsRoot`**:
  - Unified `/login` (Google Sign-In for Office + Email/Password & Magic Link for Staff/Contractors, self-healing via `syncMyRole`).
  - **Deliberately remove** the unused Camelo 6-digit cleaner code sign-in UI (`SignInGate` / `useEditor` cleaner-code path, currently `SCHEDULE_STAFF="off"`).
  - Lazy **`OfficeShell`** (`owner`/`manager`): grouped sidebar (Today · Sales & Clients · Operations [Camelo] · People & Website · Administration), 48px phone bottom bar + More sheet, top bar with EN/FR toggle.
  - Mount the 15 existing Camelo views cleanly at `/live`, `/schedule`, `/pay`, `/billing`, `/feedback` (retaining `?view=*` compatibility redirects and all `apps/ops/src/lib/*` calculation logic verbatim).
  - Lazy **`StaffShell`** placeholder (`/me/*`) ready for PR 3.
- Update `firebase.json` `freshnest-ops` CSP headers for Firebase callables, Storage, App Check, and Google Fonts.
- **Files changed:** `apps/ops/src/{Root.tsx,App.tsx,main.tsx,lib/firebase.ts}`, `apps/ops/src/i18n/*`, `apps/ops/src/components/layout/*`, `apps/ops/src/components/{SignInGate.tsx,useEditor.tsx}`, `firebase.json`, `apps/ops/e2e/*`.
- **Verification:** All 302 `apps/ops` unit tests + pretend-Camelo Playwright E2E + `?view=*` redirect tests; `functions-ops` untouched.

### PR 3 — Move FSM Staff Screens First (Proves Auth, EN/FR & Bundle Isolation) & Retire `apps/fsm`
- Migrate live FSM screens (`MyLeadsPage`, `LeadPage`, `ProfilePage`), `StaffAuthProvider`, hooks, and EN/FR i18n keys into `apps/ops` under `/me/leads`, `/me/leads/:id`, `/me/profile`.
- **Delete** unused legacy FSM scheduling screens (`ShiftBoardPage`, `MyJobsPage`, `JobPage`, `OfflineUploadProvider` — preserved in git history, rebuilt cleanly on the Wave A/B data model).
- Verify strict bundle & SW precache isolation: signing in as `contractor`/`staff` precaches/downloads zero office chunks (`recharts`, `leaflet`, office views) and triggers zero office `/api/*` requests; `/today` and `/pay` redirect back to `/me/leads`.
- Update `functions/src/lib/leadRouting.ts` (`FSM_BASE_URL` → `https://ops.freshnestco.ca/me/leads/<id>`) and `functions/test/leads.test.ts`.
- Deploy a **self-unregistering service worker + redirect HTML** to `freshnest-fsm.web.app` (explicitly excluding `/sw.js` from redirects so installed FSM PWAs cleanly unregister instead of being stranded), keeping the redirect live for 8 weeks, and remove `apps/fsm/` from `package.json` workspaces and repo.
- **Files changed:** `apps/ops/src/{pages/staff/*,components/staff/*,context/*,hooks/*,i18n/*}`, `functions/src/lib/leadRouting.ts`, `functions/test/leads.test.ts`, `firebase.json`, `apps/fsm/*` (replaced by static redirect stub or removed cleanly after redirect host deploy), `package.json`.
- **Verification:** Migrated FSM unit tests (`MyLeads`, `Profile`, `StaffAuth`, `i18n`), `functions/` lead-routing tests, emulator E2E (`contractor` isolation + FR UI + deep links), and `sw.js` precache audit pass.

### PR 4 — Extract Shared Customer/Admin Libs to `packages/shared` + Move Admin Portal As-Is
- Extract truly shared customer/admin helpers & types from `apps/customer/src/lib/` into `packages/shared` (`firebase/{firestore,agreements,gallery}` shared data/types/converters, `bookingSchema`, `cn()` utility); move Admin-only helpers (`camelo.ts`, `imageProcessing.ts`, `checklistTasks.ts`) directly into `apps/ops`.
- Move Admin pages, components, hooks, admin EN/FR i18n keys, and `e2e-admin` Playwright suite into `apps/ops` under clean root URLs (`/leads/:leadId`, `/bookings/:bookingId`, `/agreements/:id`, `/reviews`, `/gallery`, `/reports`, `/checklists`, `/staff`, `/team` [Owner-only], `/settings`, `/audit`) plus `/admin/*` compatibility redirects.
- **Delete** unused legacy Admin scheduling screens (`DispatchBoard`, `PayRatesManager`, and orphaned `AdminSectionNav` — preserved in git history).
- Remove all `/admin` routes, components, hooks, and admin i18n keys from `apps/customer`, adding **triple redirect protection** for `/admin/*`:
  1. Firebase Hosting redirects on `freshnest-prod` / `freshnest-dev` (`/admin` & `/admin/**` → `https://ops.freshnestco.ca/...`)
  2. Workbox `navigateFallbackDenylist: [/^\/admin/]` in `apps/customer/vite.config.ts`
  3. Lightweight in-app `<AdminRedirect />` component (`window.location.replace(...)`) for cached/installed customer PWAs until their SW refreshes.
- Update `functions/src/lib/leadRouting.ts` (`ADMIN_BASE_URL` → `https://ops.freshnestco.ca/leads/<id>`) and `functions/test/leads.test.ts`.
- **Files changed:** `packages/shared/src/**`, `apps/customer/src/{App.tsx,vite.config.ts,lib/*,pages/admin/*,components/admin/*,i18n/locales/{en,fr}.json}`, `apps/ops/src/{pages/admin/*,components/admin/*,hooks/*,i18n/*,e2e-admin/*}`, `functions/src/lib/leadRouting.ts`, `firebase.json`.
- **Verification:** `apps/customer` builds smaller with `noPricing.test.ts` + customer E2E green; `e2e-admin` (17 tests + axe + Manager isolation) green on `apps/ops`; `Brand_Auditor`, `Linguistic_Auditor`, `Data_Steward`, `Security_Auditor` PASS.

### PR 5 — Merge `Today` Home + Unified `Ctrl/⌘-K` Command Palette
- Combine Admin `Today` (Needs Attention, Won→Camelo sync queue, unsigned Agreements, exact Pending Bookings, Pending Reviews, My Leads, Quick Actions) with Ops `Dashboard` status into one cohesive `/today` landing screen.
- Extend `AdminCommandPalette` (`Ctrl/⌘-K`) to span **all** unified office routes (CRM records + Camelo Schedule/Pay/Billing/Live hubs + quick actions + EN/FR toggle), honoring Owner-only `/team` hiding.
- **Files changed:** `apps/ops/src/components/home/*`, `apps/ops/src/components/layout/AdminCommandPalette.tsx`, unit + Playwright E2E tests.
- **Verification:** P12 Lauren 10-second triage & P16 Ryan Manager isolation tests pass across desktop (`1280px`) and phone (`360px`).

### PR 6 — CI/CD Simplification, Live Verification & Phase 1 Close
- Simplify `.github/workflows/{firebase-preview,firebase-deploy,deploy-ops,security-audit}.yml` for the 2-app monorepo (`customer` + `ops`, removing obsolete `fsm` jobs and duplicated isolated `apps/ops` audit/install steps).
- Verify live production smoke checks (`www.freshnestco.ca`, cached & uncached `/admin` redirects, `ops.freshnestco.ca` Owner/Manager/Contractor flows, live Camelo `/api/health`, `freshnest-fsm.web.app` SW unregister + redirect).
- Update `docs/ACTIVE_CYCLE.md`, `docs/HANDOFF.md`, `user-guide/{admin-guide,staff-guide}.md`, and write `docs/reports/P3-E44-close-YYYY-MM-DD.md`.

- **Persona impact:** Delivers 100% of P12 Lauren's, P16 Ryan's, Contractor, P3 Margaret's, and P1–P6 goals in small, independently verifiable PRs with zero public-site CSS risk and zero disruption to live Camelo payroll/invoicing or cleaners.
- **Risks:** Moderate scope across PR 1 (strict TS fixes in `apps/ops`) and PR 4 (extracting shared libs + Admin move); mitigated by strict prerequisite ordering (groundwork → shell → small FSM proof → Admin move → Today merge), dev-DB PR previews, triple `/admin` redirect, and full unit/E2E/auditor gates on every PR.
- **Size:** XL (6 PRs).

---

## Strategy 3 — Single Big-Bang Rewrite (Harmonize + Replace Camelo Simultaneously)

Combine the 2-app harmonization with building native scheduling (`W2`), native timekeeping (`W3`), cleaner onboarding, and deleting `functions-ops` / Camelo in one programme before cutting over `ops.freshnestco.ca`.

- **Files changed:** Everything in Strategy 2 plus new Firestore schemas (`clients`, `sites`, `timeEvents`, `schedulingConfig`), `firestore.rules` overhauls, native dispatch/payroll/invoicing rewrites, and `functions-ops` deletion.
- **Persona impact:** Delays unifying the office portals and cleaning up `apps/customer` by months; high risk of payroll/invoicing regressions and simultaneous cleaner + office disruption.
- **Risks:** Unacceptable blast radius; violates ADR-022's incremental cutover discipline and the owner's requirement to keep Camelo running in Phase 1.
- **Size:** XXL (multi-month).

---

## Strategy Comparison

| Dimension | Strategy 1 (3 Apps, Strangler) | Strategy 2 (2 Apps, 6-PR Groundwork → FSM → Admin) ★ | Strategy 3 (Big-Bang + Camelo Replacement) |
|---|---|---|---|
| One internal app (`ops.freshnestco.ca`) | No (2–3 internal apps) | **Yes** | Yes (delayed months) |
| Zero Tailwind v4 risk to live `apps/customer` | Yes | **Yes (`apps/customer` v4 deferred)** | No |
| Fixes SW precache, dev-DB previews & TS strict first | No | **Yes (PR 1)** | Late |
| Live Camelo untouched in Phase 1 | Yes | **Yes** | No (high payroll risk) |
| Zero duplicate office screens / dead scheduling code | No | **Yes (unused legacy deleted)** | Yes |
| Proves auth, EN/FR & bundle isolation on small FSM first | No | **Yes (PR 3 before PR 4)** | No |
| Cleaners undisturbed until native cutover | Yes | **Yes (single Wave B onboarding)** | No |

---

## Future Project Handoff — Eliminating Camelo Inside `ops.freshnestco.ca` (Post-P3-E44)

After P3-E44 closes, Camelo is eliminated inside the same `ops.freshnestco.ca` app across three waves (each gets its own AGY Phase A spec/plan):
1. **Wave A — Foundation, Single Source of Truth & Nightly Camelo Mirror:**
   - Start a **nightly snapshot/copy of Camelo data** into Firestore/GCS so Wave C's final parity comparison has months of historical ground truth.
   - `W0-6` (`applyScheduleChange` with `rev` concurrency), close overdue `F18` & `F21`.
   - `W1-1`/`W1-2` (unified `clients` & `sites` + integer-cent client rates replacing `scheduleClientRates`).
   - `W1-3`/`W1-4` (availability, blocked windows for P9/P13, 2:30 pm limit for P14, ODSP/OSAP safe-to-earn caps for P7/P13, transit & Cornwall Island bridge buffers for P8/P15).
2. **Wave B — Native Scheduling & Single Cleaner Onboarding:**
   - Build native multi-cleaner Dispatch, recurring series, Shift Board + office assign, and bilingual EN/FR cleaner field experience inside `ops.freshnestco.ca/me/*` (`My Week`, GPS clock-in `timeEvents`, mandatory timestamped geo-tagged visit photos with offline IndexedDB upload queue, icon-first P10 Ahmed, French P11 Brenda / P14 Sylvie, day-before SMS).
   - Cleaners onboard **once** onto `ops.freshnestco.ca` via Firebase Auth when native scheduling + clock-in is ready.
3. **Wave C — Native Timekeeping, Report Cutover & Camelo Shutdown:**
   - Office timesheet review (`W3-1`–`W3-10`); switch the 15 Ops reports one-by-one from Camelo (`functions-ops`) to native Fresh Nest Firestore queries (adding EN/FR `t()` keys to each report as switched) while keeping `apps/ops/src/lib/*` calculation engines.
   - Pass the **2-consecutive-matching-pay-week parity gate** (backed by months of Wave A nightly Camelo history).
   - Delete `functions-ops/`, retire `P3-E42`, revoke `CAMELO_TOKEN`, and cancel Camelo.
4. **Separate Follow-Up Project:** Upgrade `apps/customer` from Tailwind CSS v3.4 to Tailwind CSS v4 cleanly on its own schedule.
