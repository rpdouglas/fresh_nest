# ADR-024 — Two-App Architecture (`www` + Unified `ops`), Tailwind v4 for `apps/ops` & `apps/fsm` Retirement

**Status:** Proposed (2026-12-05 — updated with cross-review findings; awaiting owner sign-off alongside [P3-E44](../plans/P3-E44_PLAN.md) Strategy 2)
**Date:** 2026-12-05
**Deciders:** Owner
**Extends:** [ADR-022](ADR-022-merge-fnc-landing-into-fresh-nest.md) (One Master Solution / Operations Hub), [ADR-001](ADR-001-tailwind-v3.md) (`apps/customer` remains Tailwind v3 until its own separate upgrade project; `apps/ops` permanently adopts Tailwind v4 inside root npm workspaces), [ADR-013](ADR-013-path-filtered-ci.md) (path-filtered CI), [ADR-019](ADR-019-e2e-on-emulators-pr-trial.md) (emulator E2E scope), [ADR-023](ADR-023-lucide-react-icons.md) (`lucide-react` shared across `apps/customer` and `apps/ops`)

---

## Context

Following **P3-E41** (Operations Hub live on `ops.freshnestco.ca`, `fnc-reports.web.app` retired — [`P3-E41-close-2026-12-05.md`](../reports/P3-E41-close-2026-12-05.md)) and **P3-E43** (standalone `AdminLayout` inside `apps/customer` — [`P3-E43-close-2026-12-01.md`](../reports/P3-E43-close-2026-12-01.md)), the monorepo ships four experiences across three Hosting targets and two frontend stacks:

1. **Public site & Customer Portal** (`apps/customer` → `www.freshnestco.ca`, Tailwind v3.4, TS 6)
2. **Admin Portal** (13 pages nested inside `apps/customer` at `/admin/*`, Tailwind v3.4, TS 6)
3. **Staff FSM PWA** (`apps/fsm` → `freshnest-fsm.web.app`, 7 pages, Tailwind v3.4, TS 6)
4. **Operations Hub** (`apps/ops` → `ops.freshnestco.ca`, 15 Camelo views, Tailwind v4, TS 7, TypeScript `strict` off, isolated outside root npm workspaces per ADR-022)

As analyzed in [`app-structure-review-2026-12-05.md`](../reports/app-structure-review-2026-12-05.md) and [`unified-ops-app-plan-2026-12-05.md`](../reports/unified-ops-app-plan-2026-12-05.md):
- Admin code, i18n keys, and deploys remain coupled to the public site (`www.freshnestco.ca`), blocking SEO pre-rendering (`F6`) and forcing one CSP to serve public visitors and internal office operations.
- Office staff (**P12 Lauren**, **P16 Ryan**) bounce between two office portals (`www.freshnestco.ca/admin` and `ops.freshnestco.ca`).
- Keeping `apps/ops` outside root npm workspaces prevents clean `@freshnest/shared` consumption and duplicates lockfile/audit maintenance.
- Maintaining a separate third web app (`apps/fsm`) adds a third domain, PWA install, and CI pipeline when `apps/ops/src/Root.tsx` already proves role-gated lazy loading isolates non-office users from office bundles and APIs.

---

## Decision

### 1. Two Web Applications Total (Audience-Aligned)
1. **Public Website & Customer Portal (`apps/customer` → `www.freshnestco.ca`):** Marketing, services, locations, 3-step quote flow, `/agreement/:token` (ADR-021), and Customer Portal (`/account/*`). All `/admin/*` routes, components, hooks, and admin i18n keys move out. To ensure cached/installed customer PWAs never bypass the move, `/admin/*` uses **triple redirect protection**: (a) Firebase Hosting redirect `/admin` & `/admin/**` → `https://ops.freshnestco.ca/...`, (b) Workbox `navigateFallbackDenylist: [/^\/admin/]` in `apps/customer/vite.config.ts`, and (c) an in-app `<AdminRedirect />` fallback.
2. **Unified Internal Operations App (`apps/ops` → `ops.freshnestco.ca`):** Single installable PWA hosting **Admin + Ops + FSM** behind strict **role-gated lazy shells**:
   - **Office Shell (`owner` / `manager`, ADR-017):** Unified Home (`Today`), Live Board, Sales & CRM (Leads + P3-E42 Camelo Bridge, Bookings, Agreements, Client Feedback), Camelo Operations (Schedule, Hours & Pay, Billing), People & Website (Staff, Checklists, Reviews, Gallery, Reports), and Administration (Settings, Owner-only Team & Roles, Audit Logs).
   - **Staff / Contractor Shell (`contractor` / `staff` / `supervisor`):** Lazy-loaded under `/me/*` so non-office users never download office-only chunks (`recharts`, `leaflet`, office views) or call office `/api/*` endpoints.
   - **Shell-Only PWA Precache:** Rewrite `apps/ops/src/lib/serviceWorker.ts` so `install` precaches **only** the lightweight app shell, manifest, and icons — never every built asset chunk — preventing contractor/staff phones from downloading office code.
3. **Retire `apps/fsm` (`freshnest-fsm.web.app`):** Deploy a **self-unregistering service worker + redirect HTML** to `freshnest-fsm.web.app` (explicitly excluding `/sw.js` from redirects so installed FSM PWAs cleanly unregister instead of being stranded), keep it live for an 8-week grace period, and remove `apps/fsm/` from the monorepo.

### 2. Permanent Tailwind v4 for `apps/ops`, Unified Root Workspaces & Deferred `apps/customer` v4 Upgrade
1. **`apps/ops` permanently stays on Tailwind CSS v4** (`@tailwindcss/vite`, `@import 'tailwindcss'`, `@theme`) as the unified internal app host, joining root npm workspaces (`workspaces: ["apps/customer", "apps/ops", "packages/*"]`) and retiring `apps/ops/package-lock.json`.
2. **`apps/customer` stays on Tailwind CSS v3.4 during P3-E44** (zero public-site visual regression risk). Upgrading `apps/customer` to Tailwind v4 is deferred to its own separate follow-up project. To prevent version collisions inside root npm workspaces, `tailwindcss` is declared per-app (`^3.4.19` in `apps/customer`, `^4.3.3` in `apps/ops`) rather than hoisted in root `devDependencies`.
3. **Enable TypeScript `strict: true` in `apps/ops/tsconfig.app.json`** and resolve all strictness issues across the 15 Camelo views **before** migrating FSM or Admin code in.
4. **Shared customer/admin code moves to `packages/shared` first** (`firebase/{firestore,agreements,gallery}` helpers/types, `bookingSchema`, `cn()` utility) so `apps/customer` and `apps/ops` share one typed contract with zero duplication.
5. **PR preview DB safety:** Set `VITE_FIRESTORE_DB_ID: freshnest-dev` on the `ops` PR preview job in `.github/workflows/firebase-preview.yml` so Admin/FSM previews on `freshnest-ops` never read or write `(default)` production data.
6. **`functions-ops/` (`codebase: "ops"`, `scheduleApi`)** stays isolated with its own `package-lock.json` and `firebase-admin` 14 pin until Camelo is retired in Wave C.

### 3. One Cohesive Light-Only Office Brand Theme (Phase 1)
- Eliminate the light/dark & font clash between Admin (light-only, Fresh Nest tokens) and Ops (auto `@media (prefers-color-scheme: dark)` + FNC 0023 tokens): map `apps/ops/src/index.css` CSS variables (`--surface`, `--surface-raised`, `--ink`, `--ink-muted`, `--nest-teal`, `--hairline`, etc.) onto [`docs/design-system.md`](../design-system.md) Fresh Nest brand values, disable automatic dark-mode switching for Phase 1, and raise `apps/ops` base body font size from `15px` to `16px` (`text-base`, P3 Margaret) while keeping `.frozen-grid` and `.stack-on-phone` intact.

### 4. Phase 1 Camelo Boundary, Auth & Removal of Unused Legacy Screens
1. **Camelo remains 100% the live operational source** for weekly scheduling, clock-ins, timesheets, payroll hours, and invoicing throughout Phase 1. `functions-ops` (`scheduleApi` `/api/*` endpoints) and `apps/ops/src/lib/*` calculation engines (302 unit tests + 93 functions tests) are preserved without rewrite.
2. **Unified Firebase Auth only in Phase 1:** Office (`owner`/`manager` via Google Sign-In) and Contractors/lead-owners (`contractor`/`staff`/`supervisor` via email/password or magic link, reconciled via `syncMyRole`) sign in at `ops.freshnestco.ca/login`. Regular cleaners stay **100% in the Camelo mobile app** during Phase 1 (`SCHEDULE_STAFF="off"`) and onboard **once** onto `ops.freshnestco.ca` in Wave B.
3. **Deliberately remove the Camelo 6-digit cleaner code sign-in UI** from `apps/ops` (`SignInGate` / `useEditor` cleaner-code path) when unifying on Firebase Auth.
4. **Delete unused legacy Fresh Nest scheduling screens** (`DispatchBoard`, `PayRatesManager`, `ShiftBoardPage`, `MyJobsPage`, `JobPage`, and orphaned `AdminSectionNav`) rather than porting dead code behind a flag — git history preserves every line as reference while Wave B builds native scheduling cleanly on the new `clients`/`sites`/`timeEvents` data model.

### 5. Clean URLs & Bilingual (EN/FR) Policy
1. **Clean root URLs on `ops.freshnestco.ca`:** `/today`, `/live`, `/leads/:leadId`, `/bookings/:bookingId`, `/agreements/:id`, `/schedule`, `/pay`, `/billing`, `/feedback`, `/reports`, `/staff`, `/checklists`, `/reviews`, `/gallery`, `/settings`, `/team`, `/audit`, and `/me/leads/:id`, `/me/profile` for Staff/Contractors — with compatibility redirects for `/admin/*` and legacy `?view=*` URLs. Update `functions/src/lib/leadRouting.ts` (`buildLeadUrl`) to emit `ops.freshnestco.ca` URLs directly.
2. **Bilingual EN/FR scope:** Admin screens, shared shell/navigation/command palette, and all Staff/FSM screens remain **100% bilingual EN/FR** via `react-i18next` (Admin keys extracted out of `apps/customer` into `apps/ops/src/i18n/{en,fr}.json`). The 15 Camelo Ops report views remain English-only during Phase 1 and become bilingual EN/FR as each report is rebuilt on native Fresh Nest data during Wave C.

### 6. Future Camelo Elimination Cutover Gate
1. Start a **nightly Camelo data snapshot/mirror** in Wave A so Wave C parity verification has months of historical ground truth.
2. Build native scheduling, GPS clock-in, mandatory geo-tagged photos (`P11` Brenda), ODSP/OSAP safe-to-earn caps (`P7` Carla, `P13` Marcus), blocked windows (`P9` Mike), 2:30 pm caregiver limit (`P14` Sylvie), and Cornwall Island bridge buffers (`P8` Jasmine, `P15` Daniel) inside `ops.freshnestco.ca`.
3. Cleaners onboard **once** onto `ops.freshnestco.ca` via Firebase Auth when native scheduling + clock-in is ready (Wave B).
4. Switch Ops reports one by one from Camelo (`functions-ops`) to native Fresh Nest Firestore data; **2 consecutive matching pay weeks** are required before deleting `functions-ops/`, retiring `P3-E42`, revoking `CAMELO_TOKEN`, and cancelling Camelo.

---

## Rationale
- **One internal domain & PWA (`ops.freshnestco.ca`)** eliminates office portal hopping today and gives cleaners and contractors one permanent home tomorrow without maintaining a third app.
- **Deferring `apps/customer`'s Tailwind v4 upgrade** eliminates public-site visual regression risk during P3-E44 while still allowing `apps/ops` to join root npm workspaces and consume `@freshnest/shared`.
- **Deleting unused legacy scheduling screens** removes dead code written against an obsolete single-cleaner schema, keeping the office sidebar clean and avoiding wasted porting effort before Wave B.
- **Fixing SW precache, PR preview DB routing, TypeScript strictness, and visual theme first (PR 1)** prevents real security, privacy, data-safety, and UX regressions before any Admin or FSM code moves.

---

## Consequences
**Positive:**
- Clean separation between public marketing/SEO (`apps/customer`, smaller bundle, unblocked `F6` pre-render, public-only CSP) and internal operations (`apps/ops`, `noindex`, strict RBAC, dev-DB previews).
- Single unified web lockfile (`package-lock.json`) with clean `@freshnest/shared` hoisting and TypeScript `strict: true` everywhere.
- One cohesive light-only Fresh Nest visual theme across all office screens in Phase 1; zero duplicate tabs.
- Simpler CI/CD (2 web apps instead of 3).

**Negative:**
- Temporary per-app Tailwind version split (`apps/customer` v3.4 vs. `apps/ops` v4.x) inside root workspaces until `apps/customer` runs its own dedicated Tailwind v4 upgrade project.
- Short-lived self-unregistering redirect hosting on `freshnest-fsm.web.app` (8 weeks) and triple `/admin/*` redirects on `www.freshnestco.ca`.

**Neutral:**
- `functions/` (`codebase: "default"`) and `functions-ops/` (`codebase: "ops"`) remain two Cloud Functions codebases until Camelo is retired in Wave C.
- Zero Firestore schema, collection, or security-rules changes are required for P3-E44 Phase 1 harmonization.

---

## Alternatives Considered
- **Upgrade `apps/customer` to Tailwind v4 in PR 1:** Deferred — adds visual regression risk to the live public site with no functional dependency on harmonizing `ops.freshnestco.ca`.
- **Keep legacy `DispatchBoard` / `ShiftBoardPage` / `PayRatesManager` behind `VITE_NATIVE_SCHEDULING=false`:** Rejected — porting obsolete single-cleaner UI just to hide and later rewrite it adds dead code and test maintenance.
- **Keep 3 apps on Tailwind v3 ([`app-structure-review-2026-12-05.md`](../reports/app-structure-review-2026-12-05.md)):** Rejected — maintains a third app/domain/CI pipeline and delays unifying the two office portals.
- **Keep Ops auto dark-mode alongside light-only Admin views:** Rejected — causes jarring dark/light flashing as Lauren and Ryan navigate between CRM and Camelo tabs.
