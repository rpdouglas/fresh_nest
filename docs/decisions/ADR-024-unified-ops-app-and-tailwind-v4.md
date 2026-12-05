# ADR-024 — Two-App Architecture (`www` + Unified `ops`), Whole-Repo Tailwind v4 & `apps/fsm` Retirement

**Status:** Proposed (2026-12-05 — awaiting owner sign-off alongside [P3-E44](../plans/P3-E44_PLAN.md) Strategy 2)
**Date:** 2026-12-05
**Deciders:** Owner
**Supersedes:** [ADR-001](ADR-001-tailwind-v3.md) (Tailwind CSS v3 pin — superseded once PR 1 upgrades `apps/customer` and root workspaces to Tailwind CSS v4)
**Extends:** [ADR-022](ADR-022-merge-fnc-landing-into-fresh-nest.md) (One Master Solution / Operations Hub), [ADR-013](ADR-013-path-filtered-ci.md) (path-filtered CI), [ADR-019](ADR-019-e2e-on-emulators-pr-trial.md) (emulator E2E scope), [ADR-023](ADR-023-lucide-react-icons.md) (`lucide-react` shared across `apps/customer` and `apps/ops`)

---

## Context

Following the completion of **P3-E41** (Phase 1 Operations Hub live on `ops.freshnestco.ca`, `fnc-reports.web.app` retired — [`P3-E41-close-2026-12-05.md`](../reports/P3-E41-close-2026-12-05.md)) and **P3-E43** (standalone `AdminLayout` inside `apps/customer` — [`P3-E43-close-2026-12-01.md`](../reports/P3-E43-close-2026-12-01.md)), the monorepo ships four distinct experiences across three Hosting targets and two incompatible frontend stacks:

1. **Public site & Customer Portal** (`apps/customer` → `www.freshnestco.ca`, Tailwind v3.4, TS 6)
2. **Admin Portal** (13 pages nested inside `apps/customer` at `/admin/*`, Tailwind v3.4, TS 6)
3. **Staff FSM PWA** (`apps/fsm` → `freshnest-fsm.web.app`, 7 pages, Tailwind v3.4, TS 6)
4. **Operations Hub** (`apps/ops` → `ops.freshnestco.ca`, 15 Camelo views, Tailwind v4, TS 7, isolated outside root npm workspaces per ADR-022)

As documented in [`app-structure-review-2026-12-05.md`](../reports/app-structure-review-2026-12-05.md), this split mirrors historical build order rather than user audiences:
- Admin code, i18n keys, and deploys remain coupled to the public marketing site (`www.freshnestco.ca`), blocking clean SEO/pre-render work (`F6`) and forcing one CSP to serve both public visitors and internal office operations.
- Office staff (**P12 Lauren**, **P16 Ryan**) still bounce between two office portals (`www.freshnestco.ca/admin` and `ops.freshnestco.ca`) with overlapping navigation (`Dispatch`/`Pay Rates` vs. live Camelo `Schedule`/`Hours & Pay`/`Billing`).
- Keeping `apps/ops` isolated outside root npm workspaces prevents it from consuming `@freshnest/shared` cleanly and forces duplicated lockfile/audit/CI maintenance.
- Maintaining a separate third web app (`apps/fsm`) adds a third domain, PWA install, and CI pipeline when `apps/ops/src/Root.tsx` already proves role-gated lazy loading cleanly isolates non-office users from office bundles and APIs.

---

## Decision

### 1. Two Web Applications Total (Audience-Aligned)
1. **Public Website & Customer Portal (`apps/customer` → `www.freshnestco.ca`):** Marketing, services, locations, 3-step quote flow, `/agreement/:token` (ADR-021), and Customer Portal (`/account/*`). All `/admin/*` code, routes, hooks, and admin i18n keys are extracted out; Firebase Hosting redirects `/admin` and `/admin/**` to `https://ops.freshnestco.ca/...`.
2. **Unified Internal Operations App (`apps/ops` → `ops.freshnestco.ca`):** Single installable PWA hosting **Admin + Ops + FSM** behind strict **role-gated lazy shells**:
   - **Office Shell (`owner` / `manager`, ADR-017):** Unified Home (`Today`), Live Board, Sales & CRM (Leads + P3-E42 Camelo Bridge, Bookings, Agreements, Client Feedback), Camelo Operations (Schedule, Hours & Pay, Billing), People & Website (Staff, Checklists, Reviews, Gallery, Reports), and Administration (Settings, Owner-only Team & Roles, Audit Logs).
   - **Staff / Contractor Shell (`contractor` / `staff` / `supervisor`):** Lazy-loaded separately under `/me/*` so non-office users never download office-only chunks (`recharts`, `leaflet`, office views) or call office `/api/*` endpoints. The PWA service worker precaches only the lightweight shared app shell.
3. **Retire `apps/fsm` (`freshnest-fsm.web.app`):** Once Staff/Contractor screens (`My Leads`, `Profile`, plus feature-flagged native scheduling/offline-photo modules) live inside `apps/ops`, `freshnest-fsm.web.app` serves a clean service-worker-unregistering 301 redirect to `https://ops.freshnestco.ca/me/...` for an 8-week grace period, and `apps/fsm/` is removed from the monorepo.

### 2. Whole-Repo Tailwind CSS v4 Upgrade & Unified Root Workspaces (Supersedes ADR-001)
1. Upgrade **`apps/customer`** (and root workspace tooling) from Tailwind CSS v3.4 to **Tailwind CSS v4** (`@tailwindcss/vite`, `@import "tailwindcss"`, `@theme`), removing `tailwind.config.js`, `postcss.config.js`, and `autoprefixer`.
2. Preserve **100% of Fresh Nest brand tokens** from [`docs/design-system.md`](../design-system.md) (`slate-brand`, `slate-dark`, `slate-light`, `slate-pale`, `cream`, `warm-white`, `sand`, `sand-dark`, `charcoal`, `text-muted`, `font-display`, `font-sub`, `font-body`, `rounded` 4px, `16px` minimum body text for P3 Margaret, `48px` touch targets) as `@theme` tokens. Inside `apps/ops/src/index.css`, retain the existing FNC 0023 CSS variables (`--surface`, `--ink`, `--nest-teal`, `.frozen-grid`, `.stack-on-phone`) alongside the Fresh Nest `@theme` tokens so all 15 live Camelo views render with zero regression while migrated Admin/FSM components render pixel-identically (raising `apps/ops` base body font size from `15px` to `16px`).
3. Bring `apps/ops` into root npm workspaces (`workspaces: ["apps/customer", "apps/ops", "packages/*"]`), retiring `apps/ops/package-lock.json` and enabling clean `@freshnest/shared` consumption across both web apps.
4. `functions-ops/` (`codebase: "ops"`, `scheduleApi`) remains isolated with its own `package-lock.json` and `firebase-admin` 14 pin until Camelo is retired in Phase 3.

### 3. Phase 1 Camelo Boundary, Auth & Feature-Flagged Legacy FSM
1. **Camelo remains 100% the live operational source** for weekly scheduling, clock-ins, timesheets, payroll hours, and invoicing throughout Phase 1. `functions-ops` (`scheduleApi` `/api/*` endpoints) and `apps/ops/src/lib/*` calculation logic (302 unit tests + 93 functions tests) are preserved without rewrite.
2. **Unified Firebase Auth only in Phase 1:** Office (`owner`/`manager` via Google Sign-In) and Contractors / assigned lead-owners (`contractor`/`staff`/`supervisor` via email/password or magic link, reconciled via `syncMyRole`) sign in at `ops.freshnestco.ca/login`. Regular cleaners remain **100% in the Camelo mobile app** during Phase 1 (`SCHEDULE_STAFF="off"`) and onboard **once** onto `ops.freshnestco.ca` when the future Camelo-replacement project launches.
3. **Zero duplicate office/staff tabs in Phase 1:** Legacy Fresh Nest scheduling screens (`DispatchBoard`, `PayRatesManager`, `ShiftBoardPage`, `MyJobsPage`, `JobPage`) are hidden behind `VITE_NATIVE_SCHEDULING=false` during Phase 1 and evolved in place during the Camelo-replacement project.

### 4. Clean URLs & Bilingual (EN/FR) Policy
1. **Clean root URLs on `ops.freshnestco.ca`:** `/today`, `/live`, `/leads/:leadId`, `/bookings/:bookingId`, `/agreements/:id`, `/schedule`, `/pay`, `/billing`, `/feedback`, `/reports`, `/staff`, `/checklists`, `/reviews`, `/gallery`, `/settings`, `/team`, `/audit`, and `/me/leads/:id`, `/me/profile` for Staff/Contractors — with compatibility redirects for `/admin/*` and legacy `?view=*` URLs. Update `functions/src/lib/leadRouting.ts` (`buildLeadUrl`) to emit `ops.freshnestco.ca` URLs directly.
2. **Bilingual EN/FR scope:** Admin screens, shared shell/navigation/command palette, and all Staff/FSM screens remain **100% bilingual EN/FR** via `react-i18next` (Admin keys extracted out of `apps/customer` into `apps/ops/src/i18n/{en,fr}.json`). The 15 Camelo Ops report views remain English-only during Phase 1 and become bilingual EN/FR as each report is rebuilt on native Fresh Nest data during the Camelo-replacement project.

### 5. Future Camelo Elimination Cutover Gate
1. Native scheduling, GPS clock-in, mandatory geo-tagged photos (`P11` Brenda), ODSP/OSAP safe-to-earn caps (`P7` Carla, `P13` Marcus), blocked windows (`P9` Mike), 2:30 pm caregiver limit (`P14` Sylvie), and Cornwall Island bridge buffers (`P8` Jasmine, `P15` Daniel) are built inside `ops.freshnestco.ca` behind `VITE_NATIVE_SCHEDULING`.
2. Cleaners onboard **once** onto `ops.freshnestco.ca` via Firebase Auth when native scheduling + clock-in is ready.
3. Ops reports switch from Camelo (`functions-ops`) to native Fresh Nest Firestore data one by one with nightly parity checks; **2 consecutive matching pay weeks** are required before deleting `functions-ops/`, retiring `P3-E42`, revoking `CAMELO_TOKEN`, and cancelling Camelo.

---

## Rationale
- **One internal domain & PWA (`ops.freshnestco.ca`)** eliminates office portal hopping today and gives cleaners and contractors one permanent home tomorrow without needing a third app.
- **Upgrading the whole monorepo to Tailwind v4** ends the temporary ADR-022 two-stack burden immediately instead of dragging two CSS systems and two web lockfiles across Phases 2 and 3.
- **Keeping `functions-ops` and `apps/ops/src/lib/*` untouched** protects live payroll and invoicing accuracy while harmonizing the UI shell.
- **Keeping regular cleaners on Camelo through Phase 1** avoids forcing cleaners to learn two apps or switch logins twice.

---

## Consequences
**Positive:**
- Clean separation between public marketing/SEO (`apps/customer`, smaller bundle, unblocked `F6` pre-render, public-only CSP) and internal operations (`apps/ops`, `noindex`, strict RBAC).
- Single Tailwind v4 stack and single web npm workspace/lockfile across `apps/customer`, `apps/ops`, and `packages/shared`.
- Zero duplicate tabs for Lauren (P12) and Ryan (P16) during Phase 1; unified `Today` and `Ctrl/⌘-K` palette spanning CRM and live Camelo operations.
- Simpler CI/CD (2 web apps instead of 3).

**Negative:**
- One-time Tailwind v4 migration pass across `apps/customer` (requires careful visual/a11y/E2E verification before merging PR 1).
- Updating `CLAUDE.md` and `docs/design-system.md` (done in PR 1 alongside the actual upgrade) so agents enforce Tailwind v4 `@theme` rules consistently.
- Short-lived redirect hosting on `freshnest-fsm.web.app` (8 weeks) and `/admin/*` redirects on `www.freshnestco.ca`.

**Neutral:**
- `functions/` (`codebase: "default"`) and `functions-ops/` (`codebase: "ops"`) remain two Cloud Functions codebases through Phase 1–2 until Camelo is retired.
- Zero Firestore schema, collection, or security-rules changes are required for Phase 1 harmonization.

---

## Alternatives Considered
- **Keep 3 apps on Tailwind v3 (decouple `apps/admin`, keep `apps/fsm` separate, port Ops back to v3 later — [`app-structure-review-2026-12-05.md`](../reports/app-structure-review-2026-12-05.md)):** Rejected by owner — maintains a third app/domain/CI pipeline and prolongs the Tailwind v3/v4 split across the monorepo.
- **Upgrade only `apps/ops` to Tailwind v4 while leaving `apps/customer` on Tailwind v3:** Rejected — preserves the isolated lockfile workaround and complicates `@freshnest/shared` workspace hoisting.
- **Keep legacy Dispatch / Shift Board / Pay Rates visible alongside Camelo in Phase 1:** Rejected — creates confusing duplicate tabs backed by empty/test data while Camelo is the live operational source.
- **Onboard cleaners onto `ops.freshnestco.ca` during Phase 1 via Camelo 6-digit codes:** Rejected — adds a throwaway auth mechanism and forces cleaners to transition twice instead of once when native scheduling launches.
