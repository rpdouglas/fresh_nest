# Fresh Nest Co. — Cleaning & Organizing Services

This monorepo contains the **Fresh Nest Co.** platform, serving Cornwall ON, Akwesasne, Snye QC, Long Sault, and Morrisburg.

- **Customer Site & Admin Portal:** [www.freshnestco.ca](https://www.freshnestco.ca) (`apps/customer`, Hosting target `freshnest-prod`)
- **Staff FSM PWA:** [freshnest-fsm.web.app](https://freshnest-fsm.web.app) (`apps/fsm`, Hosting target `freshnest-fsm`)
- **Operations Hub (Phase 1 — ADR-022):** [ops.freshnestco.ca](https://ops.freshnestco.ca) (`apps/ops` + `functions-ops`, Hosting target `freshnest-ops`)

---

## Architecture & Workspace Layout

| Path | Role | Workspace / Stack Notes |
| :--- | :--- | :--- |
| `apps/customer/` | Public bilingual site, Customer Portal, Client E-Agreements (`/agreement/:token`), Admin Portal (`/admin`) | Root workspace · React 19, TS strict, Vite, Tailwind v3.4, `react-i18next` (EN/FR) |
| `apps/fsm/` | Installable Staff & Contractor PWA (Shift Board, My Jobs, My Leads, Profile) | Root workspace · React 19, TS strict, Vite PWA, Tailwind v3.4, `react-i18next` (EN/FR) |
| `packages/shared/` | Shared domain types, converters, scheduling/pipeline/agreement/Camelo bridge logic | Root workspace (synced into `functions/src/shared/` via `sync-shared.cjs`) |
| `functions/` | Primary Cloud Functions (`codebase: "default"`): callables, triggers, scheduled jobs | Own `package-lock.json` · Node 22, Firebase Functions v2 |
| `apps/ops/` | Operations Hub imported from FNC Landing ([ADR-022](docs/decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md)): Dashboard, Live board, Schedule, Payroll, Invoicing, Clients, My week | **Isolated outside root workspaces** (own lockfile) · Tailwind v4 scoped exception, `oxlint`, TS 7 |
| `functions-ops/` | Ops Hub HTTP API (`codebase: "ops"`, `scheduleApi`, `us-central1`) | **Isolated outside root workspaces** (own lockfile) · Node 22, Firebase Admin 14 |
| `apps/ops/e2e/` | Playwright browser tests against pretend-Camelo server (zero external credentials) | Isolated lockfile |
| `scripts/ops-migration/` | Firestore `schedule*` migration & pay-gate parity comparison scripts | See [docs/runbooks/ops-migration.md](docs/runbooks/ops-migration.md) |

---

## Codebase & Docs Reference

Before modifying this project, read:
* [CLAUDE.md](CLAUDE.md) (symlinked by [GEMINI.md](GEMINI.md)) — AI & developer governance, ADR-022 boundaries, and the AGY 3-Phase Gate.
* [docs/HANDOFF.md](docs/HANDOFF.md) — Current cycle status, open operator steps, and what to build next.
* [docs/ACTIVE_CYCLE.md](docs/ACTIVE_CYCLE.md) — Active roadmap, epic tracking, and open follow-ups.
* [docs/PERSONAS.md](docs/PERSONAS.md) — The 16 user personas (P1–P16) that drive acceptance criteria.
* [docs/firestore-schema.md](docs/firestore-schema.md) — Strict Firestore schema (including §17 `schedule*` Ops collections).
* [docs/design-system.md](docs/design-system.md) — Brand tokens and Tailwind v3 specification (plus ADR-022 `apps/ops` exception note).
* [docs/COMPLIANCE.md](docs/COMPLIANCE.md) — CASL, PIPEDA / Quebec Law 25, WCAG 2.1 AA, and security rules policy.
* [docs/decisions/](docs/decisions/) — Accepted ADRs (`ADR-001`–`ADR-024`) and read-only FNC history in [docs/decisions/fnc/README.md](docs/decisions/fnc/README.md).
* [docs/runbooks/](docs/runbooks/) — Operational runbooks (Firestore backup/restore, Ops Hub migration).
* [docs/archive/](docs/archive/README.md) — Historical specs, plans, close reports, and superseded planning docs.

---

## Environment Configuration

Local settings can be placed in `.env.local` (gitignored). Production values are injected via GitHub Secrets in CI/CD workflows.

| Variable Name | Purpose / Allowed Values |
| :--- | :--- |
| `VITE_FIREBASE_API_KEY` | Public Firebase Web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Project ID (`freshnest-aa51e`) |
| `VITE_FIREBASE_STORAGE_BUCKET` | Storage bucket address |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase Web App ID |
| `VITE_FIREBASE_MEASUREMENT_ID` | GA4 Measurement ID |
| `VITE_FIRESTORE_DB_ID` | DB target: `(default)` (Prod) \| `freshnest-dev` (Dev/Preview) |
| `VITE_RECAPTCHA_SITE_KEY` | reCAPTCHA Enterprise site key for Firebase App Check |
| `VITE_SENTRY_DSN` | Sentry DSN (optional locally) |
| `VITE_OPS_URL` | Optional override for Admin → Operations Hub link (defaults to `https://ops.freshnestco.ca`) |
| `VITE_ADMIN_URL` | Optional override for Ops Hub → Admin Portal link |

---

## Database Isolation Architecture

Two separate Firestore databases exist in `freshnest-aa51e` ([ADR-002](docs/decisions/ADR-002-firestore-multidb.md)):
1. **`(default)`** — Production customer bookings, agreements, operational settings, and `schedule*` ops collections (covered by W0-5 daily backups).
2. **`freshnest-dev`** — Development, staging, and PR preview channel data (`P3-E42` enforces Camelo dry-run isolation on `freshnest-dev`).

Database routing is driven at build time by `VITE_FIRESTORE_DB_ID` in `apps/customer/src/lib/firebase/firebase.ts` and `apps/fsm/src/lib/firebase.ts`.

---

## Running Locally

### Customer, FSM & Primary Functions
1. **Install root & functions dependencies:**
   ```bash
   npm install
   npm --prefix functions install
   ```
2. **Run dev servers:**
   ```bash
   npm run dev:customer
   npm run dev:fsm
   ```
3. **Run unit tests, lint & builds:**
   ```bash
   npm run test:customer
   npm run test:fsm
   npm run lint
   npm run build
   npm --prefix functions run build && npm --prefix functions test
   ```
4. **Run Firestore/Storage rules tests & Playwright E2E (requires Java):**
   ```bash
   npm run test:customer:rules
   npm run test:customer:e2e
   ```

### Operations Hub (`apps/ops` & `functions-ops`, isolated lockfiles)
1. **Install ops dependencies:**
   ```bash
   npm --prefix apps/ops install
   npm --prefix functions-ops install
   npm --prefix apps/ops/e2e install
   ```
2. **Run local dev servers (pretend/read-safe Camelo mode):**
   ```bash
   npm run dev:ops:api
   npm run dev:ops
   ```
3. **Run ops checks & browser tests:**
   ```bash
   npm run lint:ops
   npm run test:ops
   npm run build:ops
   npm run build:ops:functions
   npm run test:ops:functions
   npm run test:ops:e2e
   ```

---

## Deployment Summary
- **Automatic on merge to `main` ([firebase-deploy.yml](.github/workflows/firebase-deploy.yml)):** Path-filtered deploys for `functions:default`, `freshnest-prod`, `freshnest-fsm`, and emulator-tested Firestore/Storage rules & indexes ([ADR-018](docs/decisions/ADR-018-auto-rules-deploy-on-merge.md)).
- **Path-filtered Ops Hub auto-deploy on merge to `main` ([deploy-ops.yml](.github/workflows/deploy-ops.yml)):** Deploys `functions:ops` (`scheduleApi`) and `hosting:freshnest-ops` together with an automated `/api/health` SHA check (also supports manual `workflow_dispatch`; [ADR-022](docs/decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md)).
