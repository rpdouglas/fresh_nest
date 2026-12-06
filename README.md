# Fresh Nest Co. — Cleaning & Organizing Services

This monorepo contains the **Fresh Nest Co.** platform, serving Cornwall ON, Akwesasne, Snye QC, Long Sault, and Morrisburg.

- **Public Customer Site:** [www.freshnestco.ca](https://www.freshnestco.ca) (`apps/customer`, Hosting target `freshnest-prod`; `/admin/*` redirects to `ops.freshnestco.ca`)
- **Unified Operations Hub, Admin Portal & Staff Workspace (ADR-024):** [ops.freshnestco.ca](https://ops.freshnestco.ca) (`apps/ops` + `functions-ops`, Hosting target `freshnest-ops`)
- **Retired Staff FSM Redirect:** [freshnest-fsm.web.app](https://freshnest-fsm.web.app) (`hosting/fsm-redirect`, Hosting target `freshnest-fsm` — self-unregistering SW + redirect to `ops.freshnestco.ca/me/*`)

---

## Architecture & Workspace Layout

| Path | Role | Workspace / Stack Notes |
| :--- | :--- | :--- |
| `apps/customer/` | Public bilingual site, Customer Portal, Client E-Agreements (`/agreement/:token`), `/admin/*` compatibility redirect | Root workspace · React 19, TS strict, Vite, Tailwind v3.4, `react-i18next` (EN/FR) |
| `apps/ops/` | Unified internal workspace ([ADR-024](docs/decisions/ADR-024-unified-ops-app-and-tailwind-v4.md)): Operations Hub (Camelo Schedule/Live/Pay/Billing), Admin & CRM (Leads, Bookings, Agreements, Staff, Settings, Team, Audit), unified `/today` + `Ctrl/⌘-K` palette, and role-gated Staff Workspace (`/me/*`) | Root workspace · React 19, TS strict (`strict: true`), Vite 8, Tailwind v4 (light-only Fresh Nest tokens), `oxlint`, shell-only PWA precache, `react-i18next` (EN/FR) |
| `packages/shared/` | Shared domain types, converters, Zod schemas, web helpers (`src/web/`), and scheduling/pipeline/agreement/Camelo logic (`src/domain/`, synced into `functions/src/shared/` via `sync-shared.cjs`) | Root workspace |
| `hosting/fsm-redirect/` | Static self-unregistering service worker + bilingual redirect stub for retired `freshnest-fsm.web.app` | Static hosting (`freshnest-fsm`) |
| `functions/` | Primary Cloud Functions (`codebase: "default"`): callables, triggers, scheduled jobs | Own `package-lock.json` · Node 22, Firebase Functions v2 |
| `functions-ops/` | Ops Hub HTTP API (`codebase: "ops"`, `scheduleApi`, `us-central1`) | Isolated outside root workspaces (own lockfile) · Node 22, Firebase Admin 14 |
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
| `VITE_CUSTOMER_SITE_URL` | Optional override for customer signing link origin from `apps/ops` (defaults to `https://www.freshnestco.ca`) |

---

## Database Isolation Architecture

Two separate Firestore databases exist in `freshnest-aa51e` ([ADR-002](docs/decisions/ADR-002-firestore-multidb.md)):
1. **`(default)`** — Production customer bookings, agreements, operational settings, and `schedule*` ops collections (covered by W0-5 daily backups).
2. **`freshnest-dev`** — Development, staging, and PR preview channel data (`P3-E42` enforces Camelo dry-run isolation on `freshnest-dev`).

Database routing is driven at build time by `VITE_FIRESTORE_DB_ID` in `apps/customer/src/lib/firebase/firebase.ts` and `apps/ops/src/lib/firebase.ts`.

---

## Running Locally

### Root Workspaces (`apps/customer`, `apps/ops`, `packages/shared`) & Primary Functions
1. **Install root & functions dependencies:**
   ```bash
   npm install
   npm --prefix functions install
   ```
2. **Run dev servers:**
   ```bash
   npm run dev:customer
   npm run dev:ops
   ```
3. **Run unit tests, lint & builds:**
   ```bash
   npm run test:customer
   npm run test:ops
   npm run lint
   npm run build
   npm --prefix functions run build && npm --prefix functions test
   ```
4. **Run Firestore/Storage rules tests & Playwright emulator E2E (requires Java):**
   ```bash
   npm run test:customer:rules
   npm run test:customer:e2e
   ```

### Ops API & Pretend-Camelo Browser Tests (`functions-ops/` & `apps/ops/e2e/`, isolated lockfiles)
1. **Install isolated ops backend/E2E dependencies:**
   ```bash
   npm --prefix functions-ops install
   npm --prefix apps/ops/e2e install
   ```
2. **Run local Ops API + web dev servers (pretend/read-safe Camelo mode):**
   ```bash
   npm run dev:ops:api
   npm run dev:ops
   ```
3. **Run ops API & browser checks:**
   ```bash
   npm run build:ops:functions
   npm run test:ops:functions
   npm run test:ops:e2e
   ```

---

## Deployment Summary
- **Automatic on merge to `main` ([firebase-deploy.yml](.github/workflows/firebase-deploy.yml)):** Path-filtered deploys for `functions:default`, `freshnest-prod`, `freshnest-fsm`, and emulator-tested Firestore/Storage rules & indexes ([ADR-018](docs/decisions/ADR-018-auto-rules-deploy-on-merge.md)).
- **Path-filtered Ops Hub auto-deploy on merge to `main` ([deploy-ops.yml](.github/workflows/deploy-ops.yml)):** Deploys `functions:ops` (`scheduleApi`) and `hosting:freshnest-ops` together with an automated `/api/health` SHA check (also supports manual `workflow_dispatch`; [ADR-022](docs/decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md)).
