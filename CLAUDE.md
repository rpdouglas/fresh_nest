# Fresh Nest Co. — AI Agent Context
**Version:** 3.4 | **Updated:** 2026-12-06 (P3-E44 complete — 2-app architecture: public `apps/customer` on Tailwind v3 + unified `apps/ops` on Tailwind v4 holding Ops Hub, Admin Portal, and Staff Workspace; `apps/fsm` retired)

Read this file completely before touching any file in this project.

---

## Project
Fresh Nest Co. — Cleaning & Organizing Services.
Serves Cornwall ON, Akwesasne, Snye QC, Long Sault, Morrisburg.
Two-app monorepo holding the public customer site (`apps/customer`), unified internal Operations Hub + Admin Portal + Staff Workspace (`apps/ops`, merged from FNC Landing per [ADR-022](docs/decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md) and harmonized per [ADR-024](docs/decisions/ADR-024-unified-ops-app-and-tailwind-v4.md)), shared domain types (`packages/shared`), retired FSM redirect stub (`hosting/fsm-redirect`), and two Cloud Functions codebases (`functions/` and `functions-ops/`).
Live URLs:
- Public Customer Site: `https://www.freshnestco.ca` (Hosting target `freshnest-prod` / `lilypad-freshnest.web.app`; `/admin/*` redirects to `https://ops.freshnestco.ca/*`)
- Unified Operations Hub, Admin Portal & Staff Workspace: `https://ops.freshnestco.ca` (Hosting target `freshnest-ops`, path-filtered auto-deploy on `main` via `deploy-ops.yml` with `/api/health` SHA check)
- Retired Staff FSM URL: `https://freshnest-fsm.web.app` (Hosting target `freshnest-fsm` — serves `hosting/fsm-redirect` self-unregistering SW + redirect to `https://ops.freshnestco.ca/me/*`)

---

## Monorepo Layout & Isolation (ADR-022, Extended by ADR-024)
- **Root npm workspaces (`workspaces: ["apps/customer", "apps/ops", "packages/*"]`):** share the root `package-lock.json` and `@freshnest/shared`. `tailwindcss` is declared per-app (`^3.4.19` in `apps/customer`, `^4.3.3` in `apps/ops`) so Tailwind v3 and v4 coexist cleanly without hoisting collisions. (`apps/fsm` was retired in P3-E44 PR 3.)
- **Isolated backend / E2E packages (`functions/`, `functions-ops/`, `apps/ops/e2e/`):** stay outside root npm workspace hoisting with their own `package-lock.json` files (`functions-ops` keeps `firebase-admin` 14 until Camelo is retired in Wave C). Run ops commands via root scripts (`npm run build:ops`, `npm run lint:ops`, `npm run test:ops`, `npm run build:ops:functions`, `npm run test:ops:functions`, `npm run test:ops:e2e`).

---

## Stack (exact — ADR required before any change)
### Primary Fresh Nest Stack (`apps/customer`, `packages/shared`, `functions/`)
- React 19 · TypeScript strict · Vite
- Tailwind CSS v3.4.x — **NOT v4**
- React Router (`react-router-dom` v7, multi-page: `/`, `/services/*`, `/locations/*`, `/agreement/:token`, plus `/admin/*` compatibility redirect to `ops.freshnestco.ca`)
- TanStack Query v5 + `@tanstack-query-firebase/react`
- React Hook Form + Zod
- Framer Motion
- `react-i18next` (bilingual EN/FR — launch requirement)
- `clsx` + `tailwind-merge` → `cn()` at `apps/customer/src/lib/utils/utils.ts`
- Firebase: Hosting (`freshnest-prod`, `freshnest-dev`, `freshnest-fsm`), Firestore (2 DBs), Storage, Auth (email/password + Google + magic-link, custom-claims RBAC per ADR-010/ADR-011, Owner/Manager office roles per ADR-017, contractor lead-owner role per P3-E40), App Check (reCAPTCHA Enterprise), Functions (`codebase: "default"` in `functions/`)

### Unified Internal Operations App (`apps/ops/`, `functions-ops/`) per ADR-022 & ADR-024 (Accepted)
- `apps/ops` (`ops.freshnestco.ca`, P3-E44 complete): React 19 · **TypeScript strict (`strict: true`)** · Vite 8 · **Tailwind CSS v4** (`@tailwindcss/vite`, `@import 'tailwindcss'`, `@theme` mapped to light-only Fresh Nest brand tokens & 16px body floor) · `oxlint` · `vitest` · consumes `@freshnest/shared` inside root npm workspaces · shell-only PWA precache (`serviceWorker.ts`) · PR previews target `freshnest-dev` (`VITE_FIRESTORE_DB_ID`).
- `functions-ops` (`codebase: "ops"`, HTTP `scheduleApi` + hourly scheduled `autoApproveTimesheets` in `us-central1`): Firebase Admin 14 · Zod · verifies `freshnest-aa51e` Firebase ID tokens + live `admins/{email}` allowlist (`owner`/`manager`, Strategy 2). Stays untouched while Camelo runs live scheduling/hours/payroll/invoicing.
- `schedule*` Firestore collections keep legacy dollar shapes (`scheduleInvoiced.amount`, `scheduleClientRates.rules[].dollars`) until Wave C Camelo retirement (scoped ADR-020 exception under ADR-022).
- **Hard boundary:** `apps/customer` remains on Tailwind v3 until its own dedicated Tailwind v4 upgrade project. No Tailwind v4 syntax (`@import "tailwindcss"`, `@theme`, `@tailwindcss/vite`) may enter `apps/customer`.

## Tailwind Rules — CRITICAL (`apps/customer`)
THIS IS TAILWIND v3. NOT v4. (See ADR-024 above for `apps/ops` on Tailwind v4.)
- Config file: `tailwind.config.js`
- Directives in CSS: `@tailwind base; @tailwind components; @tailwind utilities;`
- DO NOT write `@import "tailwindcss"` in `apps/customer` — v4 only
- DO NOT write `@theme` blocks in `apps/customer` — v4 only
- DO NOT install `@tailwindcss/vite` in root or `apps/customer` — v4 only
- Token names: `slate-brand`, `slate-dark`, `slate-light`, `slate-pale`,
  `cream`, `warm-white`, `sand`, `sand-dark`, `charcoal`, `text-muted`
- Font classes: `font-display`, `font-sub`, `font-body`
- Border radius for brand elements: `rounded` (4px) — not `rounded-lg`

## Firebase Architecture
- Project: `freshnest-aa51e`
- Production DB: `(default)` · Dev DB: `freshnest-dev`
- DB routing: `VITE_FIRESTORE_DB_ID` — wired in `apps/customer/src/lib/firebase/firebase.ts` and `apps/ops/src/lib/firebase.ts`
- Never hardcode database IDs anywhere except the app Firebase entrypoints (`firebase.ts`) and explicitly documented server scripts/functions
- Visit photo bucket (Ops Hub): private GCS bucket `freshnest-aa51e-schedule-photos` (`us-central1`, 1-year lifecycle)

## Bilingual Requirements
- Language: EN (default) + FR — applies to `apps/customer` (public site) and `apps/ops` Admin Portal, unified `/today` CRM workbench, Command Palette, Staff Workspace, and Sign-In / Navigation (`apps/ops/src/admin/*`, `apps/ops/src/staff/*`, `apps/ops/src/components/home/*`, `OfficeCommandPalette`, `SignInGate`, `StaffShell`, `OfficeNav`)
- **Ops Hub Phase 1 exception (ADR-022 / ADR-024):** the 15 legacy Camelo office report views in `apps/ops` stay English-only during Phase 1.
- **Release language scope is EN + FR ONLY (human decision 2026-09-30).**
  Do NOT add Arabic or any other language — no locale files, toggles, RTL handling,
  `lang`/`dir` switching, or `'ar'` values. P10 Ahmed's Arabic UI is deferred (PERSONAS.md v4.1);
  P10 is served by the icon-first UI for this release. `apps/ops/src/i18n/i18n.test.ts` enforces this.
- i18n library: `react-i18next` — configs at `apps/customer/src/i18n/index.ts` and `apps/ops/src/i18n/index.ts`
- All UI strings in `apps/customer` and `apps/ops` Admin/Staff/Sign-In/Nav/Today/Palette: in `en.json` / `fr.json` — never hardcoded in components
- Language toggle: in Navbar
- Booking Firestore field: `language: 'en' | 'fr'` — drives email/SMS language
- Confirmation emails and SMS must be sent in the client's selected language
- French copy is required at launch — not Phase 2

---

## PERSONA-BASED DEVELOPMENT CONTRACT

### Sixteen Personas — Read docs/PERSONAS.md Before Every Epic

#### Customer-Facing (P1–P6)

| ID | Name | Primary Need | Key Feature |
|---|---|---|---|
| P1 | Diane Lafleur | French UX + consistent cleaner | Bilingual + Trust Bar + Team |
| P2 | Travis McLeod | Fast mobile quote request + fast follow-up | Quote selector (3 taps, pre-fill) + SMS |
| P3 | Margaret Storey | Accessible design + phone + trust | 48px targets + 16px text + phone in nav |
| P4 | Kahnawà:ke Baptiste | Akwesasne recognition + island service | /locations/akwesasne + notes field |
| P5 | Sophie Tremblay-Gagnon | French UX + eco + Snye QC service | /locations/snye-qc + FR + gallery |
| P6 | Gallagher (Airbnb) | Turnover reliability + photo proof | /services/airbnb-turnover + priority |

#### Staff-Side / FSM (P7–P16)

| ID | Name | Primary Need | Hard Constraint |
|---|---|---|---|
| P7 | Carla | ODSP earnings protection | Pre-claim earnings check + Safe to Earn meter |
| P8 | Jasmine Beausoleil | Mobile onboarding + transit scheduling | Travel time buffer enforcement between shifts |
| P9 | Mike | Recovery commitments | Blocked-window visibility filter (shifts hidden, not greyed) |
| P10 | Ahmed | ESL accessibility | Icon-first UI (Arabic deferred — EN/FR only this release) |
| P11 | Brenda Côté | French-primary lead cleaner + photo proof | Full FR UI + mandatory timestamped geo-tagged photos |
| P12 | Lauren Arsenault | Admin operations + compliance | Dispatch, onboarding, audit trail, immutable rate snapshots |
| P13 | Marcus Oakes | Part-time student / OSAP cap | Earnings bar + self-managed blocked windows |
| P14 | Sylvie Pilon | Caregiver schedule predictability | Day-before SMS + 2:30pm hard limit + plain-language errors |
| P15 | Daniel Swamp | Akwesasne community member | Bridge commute buffer + earnings export + no AI Kanien'kéha |
| P16 | Ryan | Office manager (Manager role) — shares lead handling with Lauren | "My leads" view + assignment alert; no role-granting rights |

### Rule 1 — No persona, no feature
Before implementing any feature, identify which persona(s) it serves.
If you cannot name one, halt and ask. Do not proceed.

### Rule 2 — Persona tests are acceptance criteria
The "Persona Test" in each epic spec is a pass/fail gate for Phase C.
Margaret's booking flow must work at 768px with 48px tap targets.
Diane's confirmation must arrive in French. Travis's flow must take < 3 minutes.
These are not aspirational — they are done conditions.

### Rule 3 — Copy serves personas
- Diane and Sophie receive French copy — use t() always, never hardcode strings
- Margaret's UI: minimum 16px text, 48px touch targets, phone number visible
- Travis's UI: quote request in 3 taps from landing, zero friction, no account creation
- **No public prices or discounts (P3-E29, human decision 2026-09-30):** the customer site never shows
  prices, price ranges, % or $ discounts, referral rewards, or payment steps — pricing is agreed in the
  quote follow-up. `apps/customer/src/i18n/noPricing.test.ts` enforces this.
- Kahnawà:ke's location page: "We serve Cornwall Island" explicit, not generic
- Gallagher's service page: Airbnb host language, 11am–3pm window explicit

---

## Docs-as-Code Contract

### Read BEFORE writing any code
1. docs/PERSONAS.md — persona is absolute; identify which persona the epic serves
2. docs/firestore-schema.md — schema is law; never invent fields
3. docs/design-system.md — all token names and values
4. docs/COMPLIANCE.md — CASL, data privacy rules
5. docs/projects/[current epic].md — scope and acceptance criteria

### Update in Phase C (ticket close)
1. docs/ACTIVE_CYCLE.md — mark completed tasks ✅
2. docs/firestore-schema.md — ONLY if schema changed
3. docs/reports/ — write [epic]-close-YYYY-MM-DD.md
4. user-guide/ — if user-visible behaviour changed
5. docs/decisions/ — new ADR if permanent architectural choice made

### NEVER modify
- `docs/decisions/ADR-*.md` once Accepted (immutable)
- `docs/decisions/fnc/*.md` (read-only FNC Landing history — stays in force for `apps/ops` until a Fresh Nest ADR replaces one, per ADR-022)
- `docs/PERSONAS.md` (human-defined; AI reads only — unless the human explicitly authorises a specific change in the conversation)
- `.env.local` or any secrets file
- `firestore.rules` (security changes require human approval)

---

## AGY 3-Phase Gate

### Phase A — Planning Gate
1. Read `docs/projects/[epic].md`
2. Read `docs/PERSONAS.md` → identify primary persona(s) for this epic
3. Read `docs/design-system.md`, `docs/firestore-schema.md`, `docs/COMPLIANCE.md`
4. Generate 3-strategy plan in `docs/plans/[epic]_PLAN.md`
   - Each strategy: files changed, persona impact, risks, schema audit
5. HALT. Wait for human approval.

### Phase B — Execution
1. Execute approved strategy
2. Invoke `Brand_Auditor`: confirm Tailwind classes vs `docs/design-system.md` (respecting ADR-022 exception for `apps/ops`)
3. Invoke `Data_Steward`: confirm no invented Firestore fields vs `docs/firestore-schema.md` (including §17 for `schedule*`)
4. Invoke `Linguistic_Auditor`: confirm all UI strings in `apps/customer` and `apps/ops` Staff/Sign-In/Nav use `t()`, no hardcoded EN/FR (ADR-024 Phase 1 exception for the 15 Camelo office report views)
5. Run builds, lints, and tests for every touched area:
   - Customer / Ops / shared: `npm run build && npm run lint && npm run test:customer && npm run test:ops`
   - Cloud Functions (`functions/`): `npm --prefix functions run build && npm --prefix functions test`
   - Ops Functions & E2E (`functions-ops/` & `apps/ops/e2e/`): `npm run build:ops:functions && npm run test:ops:functions` (plus `npm run test:ops:e2e` when ops UI/API routes change)
6. If Firestore rules, indexes, or Cloud Functions were modified:
   - `functions/` (`codebase: "default"`) and `freshnest-prod` / `freshnest-fsm` hosting deploy automatically when the PR merges to `main` (`firebase-deploy.yml`, strictly scoped to `--only functions:default` per ADR-022)
   - `functions-ops/` (`codebase: "ops"`) and `freshnest-ops` hosting auto-deploy on merge to `main` via path-filtered `deploy-ops.yml` (plus manual `workflow_dispatch`) with an automated `/api/health` SHA smoke check
   - Rules and indexes deploy on merge (ADR-018): the `rules` job in `firebase-deploy.yml` runs the emulator rules tests first and deploys only if they pass. The PR merge is the human approval, so rules changes still need explicit human sign-off in the PR. `deploy-rules.yml` stays as a manual re-deploy tool
   - Agent sessions have no production credentials; see `docs/HANDOFF.md` and `docs/runbooks/ops-migration.md` for the current state and open operator steps
7. All steps pass → Phase C. Any fails → halt + write failure report + await human.

### Phase C — Ticket Close
1. Update `docs/ACTIVE_CYCLE.md` (and `docs/HANDOFF.md` if cycle state or operator steps changed)
2. Update `docs/firestore-schema.md` if schema changed
3. Write `docs/reports/[epic]-close-YYYY-MM-DD.md`
4. Verify persona test passes (name it explicitly)
5. Update `user-guide/` if user-visible behaviour changed
6. Commit and push to the session's branch (never directly to `main`; if the human handles git in a given workflow, leave a clean working tree and report clearly). Return summary.

---

## Subagent Roster
- `QA_Engineer`: unit tests (`test:customer`, `functions`, `test:ops`, `test:ops:functions`) + E2E (`test:customer:e2e`, `test:ops:e2e`), zero failures
- `Brand_Auditor`: Tailwind classes vs `docs/design-system.md` (with ADR-024 `apps/ops` boundary check)
- `Data_Steward`: Firestore ops vs `docs/firestore-schema.md` (including §17 `schedule*` collections)
- `Security_Auditor`: `firestore.rules` & `storage.rules` vs `docs/COMPLIANCE.md`
- `Linguistic_Auditor`: all UI strings in `apps/customer` & `apps/ops` Staff/Sign-In/Nav use `t()` hook; no hardcoded EN/FR text
- `TypeScript_Strict_Enforcer`: strictly enforces TypeScript types, resolving Zod schema mismatches, and fixing `tsc -b` failures without using `any` or `@ts-ignore`

## Git Rules (ABSOLUTE)
- NEVER modify ADR files once Accepted (`docs/decisions/ADR-*.md`) or archived FNC decisions (`docs/decisions/fnc/*.md`)
- ALWAYS run builds for all touched apps/functions before Phase C close
