# Handoff — where things stand

**Updated:** 2026-12-06 · **`main`:** `9fe5d3a` + P3-E44 PR 6 (P3-E44 complete — unified `ops.freshnestco.ca` live, `apps/fsm` retired, public `apps/customer` pruned)
**For:** whoever picks up next, a person or an AI agent (Claude Code, Antigravity / Gemini CLI). `GEMINI.md` is a symlink to `CLAUDE.md`, so both agents read the same rules.

Read in this order: [`CLAUDE.md`](../CLAUDE.md) → this file → [`ACTIVE_CYCLE.md`](ACTIVE_CYCLE.md) → [`gap-analysis/GAP_ANALYSIS_2026-10-27.md`](gap-analysis/GAP_ANALYSIS_2026-10-27.md) (§5–§7) → [`decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md`](decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md) → the spec and plan for the epic you pick up.

---

## 1. Completed in this cycle

| Item | What | PRs |
|---|---|---|
| P3-E35 + HOTFIX-10 | Owner/Manager roles (ADR-017); legacy `admin` retired; sign-in waits for the role and self-heals via `syncMyRole` | #40–#42, #47 |
| P3-E36 (W0-2) | Settings & Policies tab: operational settings in `settings/policy` with version history; Owner edits, Managers read; buffers, ODSP limit and caution threshold wired live | #49 |
| ADR-018 | Security rules and indexes deploy on merge after the emulator tests pass | #48 |
| P3-E32 | Public before/after gallery live (`SHOW_GALLERY = true`, real photos); CSP allows Storage images | #50, #51 |
| Architecture | Customer bundle chunking, smaller PWA precache; shared scheduling/eligibility/pipeline/agreement/Camelo domain code in `packages/shared/src/domain/` synced into `functions/src/shared/` (`functions/scripts/sync-shared.cjs`) | #46, #72, #76 |
| P3-E37 PR 1 & PR 2 (W0-3) | Server-trigger audit everywhere + History on bookings, Dispatch and staff; Audit Logs filters (**PR 3 / `F18` stamp-required still open**) | #52, #53 |
| F5 + HOTFIX-11 | E2E suite green on the emulators (29/29) and back on PRs as a non-required trial (ADR-019, Accepted); FSM staff sign-in fixed; footer contrast fixed (**trial review `F21` overdue since ~2026-11-11**) | #54, #55 |
| P3-E38 (W0-4) | Money and time conventions (ADR-020, Accepted): `America/Toronto` calendar dates & scheduled Functions, shared `time.ts` / `money.ts`, all stored money fields converted to integer `…Cents` (`F22` migrated & stripped on dev + prod, `F23` legacy dollar fields removed) | #57, #58 + F23 |
| Customer policies | Late fee, lockout and 24 h complaint wording in the FAQ and touchpoints (no amounts shown — P3-E29) | #44 |
| P3-E30 (partial) | Resend live on `freshnestco.ca` (verified DNS, new API key, multi-recipient `OWNER_EMAIL`, client `Reply-To` = `hr.freshnest@gmail.com`, quote-alert `Reply-To` = customer email). Zoho inboxes (`hello@`, `hr@`) still open | #66, #67, #70 |
| P3-E39 | Client e-agreements (Strategy 2, ADR-021 Accepted): hashed tokens, server-only callables with App Check (reCAPTCHA Enterprise), signed PDF + EN/FR emails, `/agreement/:token`, Admin → Agreements, Owner-only redaction, hourly $75/hr default | #72, #73, #75 |
| W0-5 | Firestore backups, restore drill & cost budgets: delete protection + daily/weekly native backup schedules on `(default)`, `onDailyFirestoreExport` (`03:00 America/Toronto`) → `gs://freshnest-aa51e-firestore-backups`, live restore drill into `freshnest-dev` (12/12 collections verified), CAD billing budgets (Storage, Maps/Routes, Firestore/Functions) | #74 |
| P3-E40 | Sales Pipeline (Strategy 3, closes `F11`): lead owner (default Lauren; `owner`/`manager`/`cleaner`/`lead`/`supervisor`/`contractor`), 6 stages, business-hours 2 h / 1 h SLA, append-only `leadNotes`, daily digest, pipeline analytics, FSM "My Leads" + `contractor` role | #76 |
| P3-E41 | One Master Solution, Phase 1 (Option B + Strategy 2, [ADR-022](decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md) Accepted): `schedule*` schema §17 + deny rules (#78); FNC Landing snapshot imported into `apps/ops`, `functions-ops`, `apps/ops/e2e`, `docs/decisions/fnc/`, isolated lockfiles, `deploy-ops.yml`, migration/parity scripts (#79); unified Firebase Auth Google Sign-In + live `admins/{email}` verification, Admin↔Ops nav links (#80); synced to `blurb` `live` tag `f185bc49`; **launched live 2026-12-05** on `https://ops.freshnestco.ca` (`SCHEDULE_STAFF=off`, `CAMELO_TOKEN` v2 synced, `scheduleSettings` & `schedulePlaces` seeded, `blurb` `scheduleApi` deleted & `fnc-reports.web.app` disabled, `deploy-ops.yml` auto-deploy on `main`) — [`reports/P3-E41-close-2026-12-05.md`](reports/P3-E41-close-2026-12-05.md) | #77–#80, #89 + Phase C close |
| P3-E42 | Won Lead → Camelo Bridge (Strategy 2): 4 office-only callables (`prepareLeadForCamelo`, `pushLeadToCamelo`, `addCameloClientNote`, `updateCameloJobSiteNote`), returning-client matcher, Nominatim geocoding (`schedulePlaces` cache) + rural fallback pin, `CameloSyncModal` & post-sync controls in `LeadDetailPanel`, `freshnest-dev` dry-run guard, `fake-camelo.ts` parity | #81 |
| P3-E43 | Admin Portal Modernization (Strategy 2, [ADR-023](decisions/ADR-023-lucide-react-icons.md) Accepted, closes `F20`): standalone `AdminLayout` outside marketing `Layout`, grouped desktop/tablet `AdminSidebar` + 5-item 48px phone `AdminBottomNav` + `AdminMoreSheet`, live-first `AdminHomePage` ("Today" incl. Won→Camelo sync queue & Ops Hub bridge), exact `getCountFromServer` counters, per-route lazy chunks, record deep links (`/admin/leads/:id`, `/admin/bookings/:id`, `/admin/agreements/:id`) + `AdminDetailDrawer` + lead-alert email/SMS URLs, zero-dep `Ctrl/⌘-K` `AdminCommandPalette`, shared `StatusBadge`, modernized `e2e-admin` suite | #88 |
| P3-E44 + CI speedup | Unified `ops.freshnestco.ca` App (Strategy 2, [ADR-024](decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) Accepted): 2-app architecture (`apps/customer` public on Tailwind v3 -72% modules + `apps/ops` on Tailwind v4 in root workspaces with TS `strict: true`, light-only Fresh Nest tokens, shell-only SW precache, `freshnest-dev` PR previews); unified bilingual `/login` + role-gated lazy shells; Staff Workspace migrated to `/me/*` & `apps/fsm` retired with self-unregistering SW redirect (`hosting/fsm-redirect`); Admin Portal migrated to clean root URLs (`/leads`, `/bookings`, `/agreements`, etc.) with triple `/admin` redirect on `www.freshnestco.ca`; unused legacy Dispatch/Pay Rates screens deleted; unified `/today` workbench + global `Ctrl/⌘-K` Command Palette + lazy quick modals; path-filtered & cached CI workflows — [`reports/P3-E44-close-2026-12-06.md`](reports/P3-E44-close-2026-12-06.md) | #92, #93, #95, #96, #97, #98, #99, #100 |
| P3-E45 | Unified Business Home & Business-Domain Navigation (`ops.freshnestco.ca`): above-the-fold `/today` Command Center (Quick Actions + 4 cross-domain KPI tiles, ONE unified `Needs attention` card putting `Sales & Quotes` above Camelo `Paperwork`/`Yesterday`/`Coming up`, non-overlapping `Incoming Quotes` & `My Active Follow-Ups` with `EN`/`FR` pills, `Ref #`, quoted CAD, & 1-tap `Call`, compact `Live Today`, Performance & Kudos below); business-domain desktop sidebar (`Home: Today + Live board`, `Sales & Clients`, `Operations`, `Team`, collapsible `Website & Insights` + `Admin`) with live count badges; 5-tab mobile bottom bar (`Today · Leads · Bookings · Schedule · Menu`) — [`reports/P3-E45-close-2026-12-06.md`](reports/P3-E45-close-2026-12-06.md) | PR #101 |

### Office & staff roles, as now in production (P3-E35, ADR-017, ADR-022, ADR-024)
- **Roles:**
  - **Owner:** everything across unified `ops.freshnestco.ca` (Admin/CRM + Camelo Operations Hub), plus granting or revoking Owner and Manager (`/team`).
  - **Manager:** everything else across `ops.freshnestco.ca`, including pay and invoicing (`/team` hidden).
  - `supervisor`, `lead`, and `staff`: bilingual Staff Workspace at `ops.freshnestco.ca/me/*` (regular cleaners remain on Camelo mobile app during Phase 1 and onboard once in Wave B).
  - `contractor` (P3-E40): `ops.freshnestco.ca/me/leads` and `/me/profile` only (zero office chunks precached or fetched; zero `/api/*` office calls).
  - `customer`: public customer site (`www.freshnestco.ca`).
- **Self-healing on sign-in (`syncMyRole`):** Pre-approved Owner/Manager and staff accounts reconcile their custom claims on sign-in. In `functions-ops`, `scheduleApi` also checks `admins/{email}` live so newly pre-approved Managers work immediately and revoked office accounts lose Ops Hub access immediately.
- **People:** Lauren (`freshnestcompany2023@gmail.com`) and Ryan (`rpdouglas@gmail.com`) are Owners in `admins/` (both live on `ops.freshnestco.ca`).

---

## 2. Waiting on the human

| # | What | Where it's tracked |
|---|---|---|
| H2 | Business email: **Resend & Reply-To are live** (PRs #66, #70). Still open: Zoho Mail inboxes (`hello@`, `hr@`, `lauren@`) + switching `REPLY_TO_EMAIL` from `hr.freshnest@gmail.com` to `hello@freshnestco.ca` + Careers/`hr@` code follow-up | `ACTIVE_CYCLE` F1, [`projects/P3-E30.md`](projects/P3-E30.md) |
| H3 | Confirm `OWNER_PHONE` for Cloud Functions (defaults to `(613) 861-8812`; must receive SMS) | `ACTIVE_CYCLE` F2 |
| H6 | Owner answers still open: **rates** for deep, move-out, post-construction and organizing; Lead/Trainee billing; whether breaks are billed; **island travel times**. Late-cancellation/lockout fees and backup emergency contact can be entered in Admin → Settings & Policies | Gap analysis §7, P3-E36 |
| H8 | Re-sync `firestore.dev.rules` with production (dev still allows app-side staff creates). Needs human approval (rules) | `ACTIVE_CYCLE` F15 |
| H9 | **P3-E39 e-agreements:** Live in production. Remaining launch steps: publish lawyer-approved & French-reviewed Draft v3 wording in `agreementTemplates`, then run 3-client pilot | [`projects/P3-E39.md`](projects/P3-E39.md), [`reports/P3-E39-close-2026-11-20.md`](reports/P3-E39-close-2026-11-20.md) |
| H10 | **P3-E40 post-merge operator steps:** Enter Lauren's & Ryan's mobile numbers and alert languages in Admin → Team & roles; confirm `defaultLeadOwnerEmail` & SLA targets in Settings & Policies; run `functions/scripts/backfill-booking-pipeline.cjs` (`freshnest-dev`, then `(default)` with approval) | [`reports/P3-E40-close-2026-11-23.md`](reports/P3-E40-close-2026-11-23.md) |
| H11 | **P3-E41 Ops Hub post-close tidy-up (✅ live on `ops.freshnestco.ca`, `fnc-reports.web.app` disabled & `scheduleApi` deleted 2026-12-05):** 1-click archive `rpdouglas/blurb` on GitHub (*Settings → Danger Zone → Archive this repository*); optionally have Lauren spot-check 1 recent pay period against QuickBooks; when ready to onboard cleaners, follow [`runbooks/ops-migration.md`](runbooks/ops-migration.md) §6 to open `SCHEDULE_STAFF` | [`reports/P3-E41-close-2026-12-05.md`](reports/P3-E41-close-2026-12-05.md), [`runbooks/ops-migration.md`](runbooks/ops-migration.md) |
| H12 | **P3-E42 Won Lead → Camelo Bridge (PR #81 merged 2026-11-26; `CAMELO_TOKEN` v2 deployed to all 4 callables 2026-12-05):** Verify `freshnest-dev` dry-run banner and run a live sync on a real Won lead in production | [`projects/P3-E42.md`](projects/P3-E42.md), [`reports/P3-E42-close-2026-11-25.md`](reports/P3-E42-close-2026-11-25.md) |
| H13 | **Contractor policy decision (`Q6`):** Reconcile gap analysis §7 #14 ("all staff are employees") with P3-E40's `contractor` lead-owner role (confirm whether contractors stay sales/lead-only or need contractor agreement templates in Wave 1) | [`projects/P3-E41.md`](projects/P3-E41.md) Q6 |

---

## 3. What to build next (owner-approved order)

### Immediate priorities (close out current wave / overdue gates)
1. **Wave A Kickoff — Nightly Camelo Mirror + Overdue Wave 0 Gates:**
   - Start a **nightly Camelo data snapshot** into Firestore/GCS so Wave C's 2-pay-week parity gate has months of historical ground truth.
   - **W0-3 PR 3 (`F18`, overdue since ~2026-11-11):** Make the `lastChange` audit stamp required in `firestore.rules` (human rules approval).
   - **ADR-019 Trial Review (`F21`, overdue since ~2026-11-11):** Review `e2e` PR stability and write the follow-up ADR making `e2e` a required PR check.
   - **W0-6:** Server-checked schedule write path (`applyScheduleChange` with `rev`).
2. **Phase 2 / Wave B — One Client Record & Native Cleaner App (`W1-1`–`W1-5` + `W2`):** Unblocked now that **P3-E44** is live on `ops.freshnestco.ca`. Build unified `clients`/`sites` + native scheduling & cleaner `My week`/clock-in/visit photos inside bilingual `ops.freshnestco.ca/me/*` so cleaners onboard **once**.
3. **Separate Follow-Up Project:** Upgrade `apps/customer` from Tailwind CSS v3.4 to Tailwind CSS v4 on its own dedicated PR/project.

### Next programme phases (One Master Solution × FSM Waves)
See [`ACTIVE_CYCLE.md`](ACTIVE_CYCLE.md) and [`plans/P3-E44_PLAN.md`](plans/P3-E44_PLAN.md) for the unified roadmap mapping:
- **Wave A & Wave B (Phase 2 / FSM Waves 1–2):** Nightly Camelo mirror, unified `clients` & `sites` with Camelo IDs (`W1-1`–`W1-2`), integer-cent client rates replacing `scheduleClientRates`, availability/blocked windows/ODSP/OSAP/travel buffers (`W1-3`–`W1-4`, folding remaining `P3-E27` onboarding slices B2/C/D pending owner confirmation), agreement dashboards/alerts (`W1-5`), native multi-cleaner Dispatch/recurring series (`W2-1`–`W2-8`), and bilingual cleaner **My week + GPS clock-in + visit photos** inside `ops.freshnestco.ca/me/*` (`P11` Brenda / `P14` Sylvie FR).
- **Wave C (Phase 3 / FSM Wave 3 — Camelo cutover gate):** Payroll-grade crew time capture & office review (`W3-1`–`W3-10`), switch the 15 `apps/ops` reports one by one from Camelo (`functions-ops`) to native Fresh Nest data (adding EN/FR `t()` keys as switched) with nightly parity, pass the 2-consecutive-matching-pay-week parity gate, and retire `functions-ops/` & Camelo.

Smaller AI-owned follow-ups are in [`ACTIVE_CYCLE.md`](ACTIVE_CYCLE.md) → Open Follow-Ups: `F6` (pre-render), `F7` (review-email links), `F13` (tighten public bookings create rule), `F14` (server-side date check & `Ref #`), `F17` (delete no-op `onStaffUpdatedTrigger`), `F19` (move `reviewSubmitted` flag to server trigger). (`F20` closed by P3-E43.)

### Active owner decisions that override older specs
- **Operational data in production (ADR-022; updated 2026-12-03):** Live quotes and agreements exist in `(default)`. `fnc-reports.web.app` is not used in production today; real `schedule*` operational data starts in `freshnest-aa51e` at `ops.freshnestco.ca` launch (seeding only config/rates from `lilypad-strategy-design`). The old "clean slate, test data only" rule applies only to legacy `staff`/`jobs` test records.
- **Camelo stays the operational source through Phase 2–3 (ADR-022):** Supersedes Gap Analysis §7 #8 ("enter by hand / drop parity"). `P3-E42` bridges Won leads into Camelo; Phase 3 uses nightly parity before cutover.
- **Keep both shift models** (office assign + Shift Board open claim).
- **Managers see pay** (ADR-017; only Owners grant/revoke office roles).
- **Billing starts at clock-in**; mostly time windows; 10 h/day max; no fixed workday.
- **EN/FR only** for `apps/customer` and `apps/ops` Admin/Staff/Sign-In/Nav/Today/Palette (Arabic deferred); the 15 legacy Camelo office report views in `apps/ops` stay EN in Phase 1 (ADR-022 / ADR-024).
- **No public prices or discounts** (P3-E29; private `noindex` `/agreement/:token` exception per P3-E39 / ADR-021).

---

## 4. How work flows here

- **Gates:** Every epic goes Phase A (spec + 3-strategy plan, **halt for approval**) → Phase B (execute + auditors + builds/tests) → Phase C (close report, `ACTIVE_CYCLE.md`, `HANDOFF.md`, `user-guide/`). See [`CLAUDE.md`](../CLAUDE.md).
- **Deploys:**
  - Merging to `main` auto-deploys `functions:default`, `freshnest-prod`, and `freshnest-fsm` ([`firebase-deploy.yml`](../.github/workflows/firebase-deploy.yml), path-filtered per ADR-013/ADR-022).
  - **Rules and indexes also deploy on merge** ([ADR-018](decisions/ADR-018-auto-rules-deploy-on-merge.md)): the `rules` job runs the emulator rules tests and deploys only if they pass. Merging a PR touching `firestore.rules` / `storage.rules` is the human approval. [`deploy-rules.yml`](../.github/workflows/deploy-rules.yml) remains for manual re-deploys.
  - **Ops Hub (`apps/ops` + `functions-ops`) auto-deploys on merge to `main`** via path-filtered [`deploy-ops.yml`](../.github/workflows/deploy-ops.yml) (plus manual `workflow_dispatch`) with an automated `/api/health` SHA smoke check.
- **Agent limits:**
  - No production credentials. Admin scripts (backfills, migrations, bucket copies, Secret Manager) are human steps.
  - Pushes go only to the session's assigned branch; never force-push.
- **Checks to run before pushing:**
  - `apps/customer`: `npm run test:customer`, `npm --workspace=apps/customer run lint`, `npm run build:customer`
  - `apps/ops`: `npm run lint:ops`, `npm run test:ops`, `npm run build:ops`
  - `functions`: `npm --prefix functions run build`, `npm --prefix functions test`
  - `functions-ops`: `npx --prefix functions-ops tsc --noEmit -p tsconfig.check.json`, `npm run test:ops:functions`, `npm run build:ops:functions`
  - Ops migration scripts: `node --test scripts/ops-migration/ops-migration.test.mjs`
  - Ops browser E2E (pretend Camelo, zero credentials): `npm run test:ops:e2e`
  - Rules (needs Java): `npm run test:customer:rules`
  - Customer + Ops Staff emulator E2E persona flows (needs Java and `npm ci` in `functions/`): `npm run test:customer:e2e` (ADR-019)
- **CI:** [`firebase-preview.yml`](../.github/workflows/firebase-preview.yml) runs path-filtered jobs (`customer`, `lighthouse`, `functions`, `rules`, `e2e`, `ops`, `ops-e2e`, `audit`) plus `codeql.yml` and `docs-check.yml`, and posts 7-day `freshnest-dev` preview URLs on PRs. [`security-audit.yml`](../.github/workflows/security-audit.yml) audits production dependencies daily across root (`.`), `functions`, and `functions-ops`. [`e2e.yml`](../.github/workflows/e2e.yml) runs weekly emulator + pretend-Camelo E2E suites.
- **Never edit:**
  - accepted ADRs (`docs/decisions/ADR-*.md`) or archived FNC decisions (`docs/decisions/fnc/*.md`);
  - `docs/PERSONAS.md` without explicit human authorization;
  - secrets;
  - `firestore.rules` without human approval.
- **Human-maintained:** `docs/COMPLIANCE.md` (updated only on human authorization).

---

## 5. Where things are

| Need | File |
|---|---|
| AI & developer governance | [`../CLAUDE.md`](../CLAUDE.md) (symlinked by `GEMINI.md`) |
| Unified roadmap, epic status & follow-ups | [`ACTIVE_CYCLE.md`](ACTIVE_CYCLE.md) |
| FSM spec vs. app: gaps, wave backlog, owner answers | [`gap-analysis/GAP_ANALYSIS_2026-10-27.md`](gap-analysis/GAP_ANALYSIS_2026-10-27.md) |
| Specs and plans | `projects/` and `plans/` (active / open-handoff: `P3-E30`, `P3-E37`, `P3-E39`–`P3-E42`, `P3-E44`; closed specs/plans in [`archive/`](archive/README.md)) |
| Close reports | `reports/` (open-handoff & recent: `P3-E37`, `P3-E39`–`P3-E43`; closed reports in [`archive/reports/`](archive/README.md)) |
| Decisions | `decisions/` (`ADR-001`–`ADR-024`; latest: `ADR-022` Ops Hub merge, `ADR-023` `lucide-react`, `ADR-024` unified `ops` app & Tailwind v4) & read-only FNC history in [`decisions/fnc/README.md`](decisions/fnc/README.md) |
| Operational runbooks | [`runbooks/firestore-backup-and-restore.md`](runbooks/firestore-backup-and-restore.md), [`runbooks/ops-migration.md`](runbooks/ops-migration.md) |
| Data model | [`firestore-schema.md`](firestore-schema.md) (incl. §17 `schedule*` Ops collections) |
| User guides | [`../apps/docs/docs/admin/getting-started.md`](../apps/docs/docs/admin/getting-started.md), [`../apps/docs/docs/staff/index.md`](../apps/docs/docs/staff/index.md), [`../user-guide/booking-guide.md`](../user-guide/booking-guide.md) |
| Role logic | `functions/src/lib/roles.ts` (default functions), `functions-ops/src/who.ts` (ops API), `packages/shared/src/roles.ts` (apps) |
