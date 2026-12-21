# Active Cycle Roadmap — Phase 3 & One Master Solution

This file tracks the active cycle status for the **Fresh Nest Co.** platform — unifying the Phase 3 backlog, the **FSM Waves** ([`gap-analysis/GAP_ANALYSIS_2026-10-27.md`](gap-analysis/GAP_ANALYSIS_2026-10-27.md)), and the **One Master Solution** 4-phase Ops Hub merge ([ADR-022](decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md)).
> Historical baseline (superseded by this file, `GAP_ANALYSIS_2026-10-27.md`, and `ADR-022`): [`docs/reports/freshnest-master-project-plan-v4.md`](archive/reports/freshnest-master-project-plan-v4.md).
**Picking up work?** Start with [`HANDOFF.md`](HANDOFF.md): what's in flight, what waits on the human, what to build next (updated 2026-12-06).

---

## Completed History

| Phase | Status | Close date |
| :--- | :--- | :--- |
| Phase 1 — Stabilize & Secure (10 epics) | ✅ Complete | 2026-06-16 |
| Phase 2 — Compete (10 epics + HOTFIX-01) | ✅ Complete | 2026-06-18 |

> **Note on Phase 1/2 carryovers:** P1-E3 (Stripe), P1-E5 (Route Splitting), P1-E6 (Admin Booking Creation), P1-E7 (Observability), P1-E8 (CI/CD) and P2-E5 (Accessibility) were scoped but never implemented. They were promoted into Phase 3 as P3-E1 through P3-E6 and all six are complete.

---

## Unified Programme Roadmap (One Master Solution × FSM Waves)

Adopted 2026-11-23 via [ADR-022](decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md) (reversing FNC decision 0046). This supersedes the June 2026 sprint sequence below.

| Programme Phase | Maps to FSM Waves | Scope & Active Epics | Exit Gate | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0 — Decide & Freeze** | — | Approve Option B, accept ADR-022, record `blurb` decision 0047 (freeze later paused by [decision 0048](decisions/fnc/0048-keep-developing-here-until-fresh-nest-is-ready.md) until cutover; synced from `blurb` `live` tag `f185bc49`), one sales pipeline (`P3-E40`) | Owner sign-off + ADR-022 Accepted | ✅ Complete 2026-11-23 |
| **Phase 1 — Move FNC Landing In + Unify `ops.freshnestco.ca` + Camelo Bridge** | Wave 0 wrap-up (`W0-1`–`W0-5` ✅; `W0-3 PR 3`/`F18`, `F21`, `W0-6` open) | **`P3-E41`** (`apps/ops`, `functions-ops`, `schedule*` rules/schema, unified Owner/Manager Firebase Auth, live `ops.freshnestco.ca`, `fnc-reports.web.app` retired — **✅ closed 2026-12-05**); **`P3-E42`** (Won Lead → Camelo Bridge — **✅ merged PR #81**, `CAMELO_TOKEN` v2 live); **`P3-E44`** (Unified 2-app architecture per [ADR-024](decisions/ADR-024-unified-ops-app-and-tailwind-v4.md): `apps/ops` absorbs Admin Portal + Staff Workspace `/me/*`, `apps/fsm` retired with self-unregistering SW redirect, unified `/today` + `Ctrl/⌘-K` palette — **✅ closed 2026-12-06**) | Single internal workspace live on `ops.freshnestco.ca` with live Camelo data, triple `/admin` redirect from `www.freshnestco.ca`, and `freshnest-fsm.web.app` retired ([close report](reports/P3-E44-close-2026-12-06.md)) | ✅ Complete 2026-12-06 |
| **Phase 2 — One Client Record & Native Cleaner App** | FSM Wave 1 (`W1-1`–`W1-5`; fold remaining `P3-E27` B2/C/D pending owner OK) + Nightly Camelo Mirror | Start nightly Camelo data snapshot (parity history), unified `clients` & `sites` with Camelo IDs, integer-cent client rates replacing `scheduleClientRates`, cleaner **My week + clock-in + visit photos** inside bilingual `ops.freshnestco.ca/me/*` (`P11`/`P14` FR, single onboarding), employees/availability/time-off, agreements dashboard/alerts (building on `P3-E39`) | Every cleaner onboarded once on `ops.freshnestco.ca/me/*` | ⬜ Ready to start |
| **Phase 3 — Replace Camelo Report by Report** | FSM Waves 2–3 (`W2-1`–`W2-8`, `W3-1`–`W3-10`) | Scheduling core (multi-cleaner, drive time, recurring series, Fit-it-for-me), payroll-grade `timeEvents` & visit review, switch the 15 `apps/ops` reports one by one from Camelo to Fresh Nest data with nightly parity (adding EN/FR keys as switched), retire `functions-ops/` & Camelo; separate follow-up project upgrades `apps/customer` to Tailwind v4 | 2 consecutive pay weeks match Camelo; Camelo retired | ⬜ Planned |
| **Phase 4 — Growth & Post-Cutover** | FSM Wave 4 + selected Band C/D | Wave billing bridge (`W4-1`), quality/incidents, PIPEDA erasure (`P3-E15`), bilingual path SEO (`P3-E12`), re-pointing portal/reviews/referrals onto clients & visits | Per-epic acceptance criteria | ⬜ Backlog |

---

## Current Phase: Phase 3 — Stabilize Carryovers, Scale, Harden & Merge Ops

**Goal:** Close all unimplemented Phase 1/2 items, eliminate live production bugs, unify Fresh Nest with FNC Landing (`apps/ops`), and establish the architectural foundations (Wave 0) that make Phase 2–3 / FSM Waves 1–3 safe to build.
**Active epic range:** `P3-E1`–`P3-E44` + `W0-5` + `HOTFIX-02`–`HOTFIX-11` (see Unified Programme Roadmap above for sequencing; closed epic specs, plans, and close reports are archived under [`archive/`](archive/README.md)).

---

### Band A — Carryover Critical Items
*Must ship before Band C or D growth work begins.*

| Epic ID | Epic Name | Complexity | Priority | Status |
| :--- | :--- | :--- | :--- | :--- |
| **P3-E1** | Stripe Payment Integration *(was P1-E3)* | XL | P0 | ✅ Completed 2026-06-21 |
| **P3-E2** | Route Code Splitting *(was P1-E5)* | M | P1 | ✅ Completed 2026-06-21 |
| **P3-E3** | Admin Booking Creation *(was P1-E6)* | L | P1 | ✅ Completed 2026-06-21 |
| **P3-E4** | Observability & Error Tracking *(was P1-E7)* | M | P1 | ✅ Completed 2026-06-18 |
| **P3-E5** | CI/CD Pipeline Hardening *(was P1-E8)* | S | P1 | ✅ Completed 2026-06-18 |
| **P3-E6** | Accessibility Pass WCAG 2.1 AA *(was P2-E5)* | M | P2 | ✅ Completed 2026-06-21 |

---

### Band B — Live Production Bug Fixes
*Complete within first 2 weeks of Phase 3, in parallel with Band A carryovers.*

| Epic ID | Epic Name | Complexity | Priority | Status |
| :--- | :--- | :--- | :--- | :--- |
| **P3-E7** | Cloud Functions Critical Bug Fixes | S | P0 | ✅ Completed 2026-06-18 |
| **P3-E8** | `useBookings` Server-Side Filtering Fix | M | P1 | ✅ Completed 2026-06-21 |
| **P3-E9** | Remove `window.__MOCK_*` from Production | S | P1 | ✅ Completed 2026-06-18 |
| **HOTFIX-02** | Shift Board permission fix — `listOpenShifts` callable, `test:rules` fix, CI functions deploy, Node 22 runtime | M | P0 | ✅ Completed 2026-09-30 |
| **P3-E30** | Business Email Setup — Zoho Mail inboxes + Resend domain/API key (Resend live 2026-11-14) | S | P0 | 🟡 Partly done — Resend verified + live 2026-11-14 (PR #66, multi-recipient Gmail alerts confirmed) & Reply-To live (PR #70, client Reply-To `hr.freshnest@gmail.com`, quote-alert Reply-To customer); Zoho inboxes (`hello@`, `hr@`) + switching `REPLY_TO_EMAIL` to `hello@` + `hr@` Careers/welcome follow-up still open. See [`projects/P3-E30.md`](projects/P3-E30.md) |
| **P3-E31** | Home hero reorder (logo → serving statement → headline), hide gallery / team / reviews behind flags, FAQ payment methods fix | S | P1 | ✅ Completed 2026-10-04 — see [`reports/P3-E31-close-2026-10-04.md`](archive/reports/P3-E31-close-2026-10-04.md) |
| **P3-E32** | Before/after gallery managed from the admin page — phone upload, uniform photo fitting, publish/feature/reorder | M | P2 | ✅ Completed 2026-10-27 (`SHOW_GALLERY = true`, real photos uploaded, [ADR-015](decisions/ADR-015-gallery-storage-and-browser-image-processing.md) Accepted) — see [`reports/P3-E32-close-2026-10-27.md`](archive/reports/P3-E32-close-2026-10-27.md) |
| **HOTFIX-03** | Quote flow fixes — renewals no longer sent as quote requests, reminders only for confirmed bookings, Dispatch Board assignment transaction | S | P0 | ✅ Completed 2026-10-26 — see [`reports/HOTFIX-03-close-2026-10-26.md`](archive/reports/HOTFIX-03-close-2026-10-26.md) |
| **HOTFIX-04** | Owner text alert for new quote requests and renewals (email down per P3-E30); admin guide: checking pending requests | S | P0 | ✅ Completed 2026-10-27 — see [`reports/HOTFIX-04-close-2026-10-27.md`](archive/reports/HOTFIX-04-close-2026-10-27.md) |
| **P3-E35** | Roles: Owner and Manager (wave 0, W0-1) — `admin`→`owner`, new `manager` with full office access; only Owners grant/revoke office roles; Team & roles section | M | P1 | ✅ Completed 2026-10-27 (PRs #40, #41, #42; rules deployed; Lauren verified as Owner) — see [`reports/P3-E35-close-2026-10-27.md`](archive/reports/P3-E35-close-2026-10-27.md) |
| **P3-E36** | Operational Settings & Policy Record with Versioned History (wave 0, W0-2) — `settings/policy` + `settings/policy/history/{version}`, `updatePolicySettings` Owner-only callable, Admin Settings & Policies tab (Owners edit, Managers read-only), live travel buffer & ODSP threshold wiring | M | P1 | ✅ Completed 2026-10-27 — see [`reports/P3-E36-close-2026-10-27.md`](archive/reports/P3-E36-close-2026-10-27.md) |
| **P3-E37** | Audit everywhere (wave 0, W0-3) — server triggers + `lastChange` stamp on bookings, jobs, staff, checklists, pay rates, gallery, reviews (incl. delete snapshots); audit log locked to server writes; History on records + Audit Logs filters; 7-year retention (cleanup in P3-E15) | M–L | P1 | ✅ Code complete 2026-10-28 — PR 1 (#52) and PR 2 (#53, History on bookings / Dispatch / staff, Audit Logs filters) merged and deployed; **PR 3 (stamp required, F18) ~2 weeks after PR 1** — [`reports/P3-E37-close-2026-10-28.md`](reports/P3-E37-close-2026-10-28.md) · see [`projects/P3-E37.md`](projects/P3-E37.md) |
| **P3-E38** | Money and time conventions (wave 0, W0-4) — ADR-020: Toronto calendar dates, UTC instants, scheduled Functions on Toronto time, integer cents; shared `time.ts` / `money.ts`; clock fixes (Dispatch Board, dashboards, quote form, earnings rollover, reminders); money fields to `…Cents` | M–L | P1 | ✅ Completed 2026-10-28 — Strategy 2: **PR 1** (#57, conventions and clock fixes), **PR 2** (#58, money to cents & rules), **F22** migration + strip run on dev & prod, and **PR 3** (`F23`, legacy dollar clean-up) · [`reports/P3-E38-close-2026-10-28.md`](archive/reports/P3-E38-close-2026-10-28.md) · see [`projects/P3-E38.md`](archive/projects/P3-E38.md) |
| **P3-E39** | Client e-agreements — click-to-sign by private link (hashed token, server-only callables), signed PDF + emails EN/FR, Admin → Agreements; first slice of the wave 1 Agreements module (FSM spec Part 4) | L | P1 | ✅ Deployed 2026-11-21 (PRs #72, #73; Strategy 2, [ADR-021](decisions/ADR-021-public-signing-by-private-link.md) Accepted, App Check w/ reCAPTCHA Enterprise live, templates seeded on dev & prod) · [`reports/P3-E39-close-2026-11-20.md`](reports/P3-E39-close-2026-11-20.md) |
| **W0-5** | Scheduled Firestore exports, rehearsed restore drill & cost budgets (`MP-S6.P4`, `MP-S5.11`) — `(default)` delete protection + native daily/weekly backups, `onDailyFirestoreExport` (`03:00 America/Toronto`), live restore drill into `freshnest-dev` (12/12 collections verified), CAD billing budgets (Storage, Maps/Routes, Firestore/Functions), runbook | S–M | P0 | ✅ Completed 2026-11-21 — [`projects/W0-5.md`](archive/projects/W0-5.md) · [`runbooks/firestore-backup-and-restore.md`](runbooks/firestore-backup-and-restore.md) · [`reports/W0-5-close-2026-11-21.md`](archive/reports/W0-5-close-2026-11-21.md) |
| **ADR-018** | Automatic CI deployment for Firestore & Storage security rules (emulator-tested `rules` job in `firebase-deploy.yml`) | S | P1 | ✅ Completed 2026-10-27 (PR #48, deployed) — see [`decisions/ADR-018-auto-rules-deploy-on-merge.md`](decisions/ADR-018-auto-rules-deploy-on-merge.md) |
| **HOTFIX-11** | FSM staff sign-in — removed the signed-out `staff` email lookup that the rules always denied (no password or magic-link sign-in worked); refusal message for non-staff accounts no longer erased | S | P0 | ✅ Completed 2026-10-28 (PR #54, FSM deployed) — found by F5; **human:** sign in on a phone with a password to confirm; see [`reports/HOTFIX-11-fsm-signin-2026-10-28.md`](archive/reports/HOTFIX-11-fsm-signin-2026-10-28.md) |
| **HOTFIX-10** | First sign-in role sync & `syncMyRole` self-healing callable — waits for role claim with bilingual progress indicator and reconciles pre-approved / legacy accounts on sign-in | S | P1 | ✅ Completed 2026-10-27 (PR #47, deployed; Lauren sign-in verified) — see [`reports/HOTFIX-10-close-2026-10-27.md`](archive/reports/HOTFIX-10-close-2026-10-27.md) |
| **HOTFIX-09** | Stripe: `createPaymentIntent` requires sign-in; webhook accepts only Stripe-signed events (unsigned fallback removed) | S | P2 | ✅ Completed 2026-10-27 (PR #38, deployed) — see [`reports/HOTFIX-09-stripe-auth-2026-10-27.md`](archive/reports/HOTFIX-09-stripe-auth-2026-10-27.md) |
| **HOTFIX-08** | Double-booking a cleaner is a blocking error in the booking panel and Dispatch Board — no override (was an overridable travel warning) | S | P1 | ✅ Completed 2026-10-27 (PR #38, deployed) — see [`reports/HOTFIX-08-overlap-not-overridable-2026-10-27.md`](archive/reports/HOTFIX-08-overlap-not-overridable-2026-10-27.md) |
| **HOTFIX-07** | Staff notifications "mark as read" — recipient may set `read: true` only (rules were denying every update, so the unread badge never cleared) | S | P1 | ✅ Completed 2026-10-27 — rules deployed (Deploy Security Rules #2), badge check passed — see [`reports/HOTFIX-07-notifications-mark-read-2026-10-27.md`](archive/reports/HOTFIX-07-notifications-mark-read-2026-10-27.md) |
| **HOTFIX-06** | Crew job photos — Storage rule for `jobs/{jobId}/photos/{uid}/…` (uploads were denied in production); manual **Deploy Security Rules** workflow (ADR-016, accepted 2026-10-27) | S | P0 | ✅ Completed 2026-10-27 — deployed via the workflow, phone test passed — see [`reports/HOTFIX-06-crew-photo-storage-2026-10-27.md`](archive/reports/HOTFIX-06-crew-photo-storage-2026-10-27.md) |
| **HOTFIX-05** | Booking emails stored lowercased so customers see their requests in the portal; renewal dedupe covers both spellings | S | P1 | ✅ Completed 2026-10-27 (backfill script for older bookings merged in PR #34, not yet run — see follow-ups) — see [`reports/HOTFIX-05-close-2026-10-27.md`](archive/reports/HOTFIX-05-close-2026-10-27.md) |
| **ADR-014** | CI gates scoped to what changed — deploy audit moved to a daily job, E2E weekly, rules tests + lint on PRs, per-workflow filters | S | P1 | ✅ Completed 2026-10-27 — see [`reports/ADR-014-ci-close-2026-10-27.md`](archive/reports/ADR-014-ci-close-2026-10-27.md) |
| **SEO-01** | SEO/AEO quick fixes — privacy policy copy, `www.freshnestco.ca` canonicals, FR self-canonicals, robots/sitemap/llms.txt, noindex + 404, JSON-LD images | S | P1 | ✅ Completed 2026-10-27 (PRs #33, #34) — live on `www.freshnestco.ca`; see [`reports/SEO-01-close-2026-10-27.md`](archive/reports/SEO-01-close-2026-10-27.md) |
| **P3-E33** | Admin mobile, phase 1 — phone shell (no footer/cookie banner), section switcher + `?tab=`, accessible dialogs with sticky actions, cancel/confirm confirmation, admin copy/markup bug fixes; desktop unchanged | S–M | P1 | ✅ Complete 2026-10-27 (Strategy 2): [`reports/P3-E33-close-2026-10-27.md`](archive/reports/P3-E33-close-2026-10-27.md) · review: [`reports/admin-mobile-review-2026-10-27.md`](archive/reports/admin-mobile-review-2026-10-27.md) |
| **P3-E34** | Task lists on scheduled jobs — pick a saved list or build a custom one per job (Dispatch card, booking panel, New Booking); tasks copied onto the job; "use for future visits" carried by renewals; staff app reads the job's copy; open-jobs backfill script | M | P1 | ✅ Complete 2026-10-27 (Strategy 2): [`reports/P3-E34-close-2026-10-27.md`](archive/reports/P3-E34-close-2026-10-27.md) · backfill verified 2026-10-28 (`0` open jobs needing update in dev & prod) |

---

### Band C — Scale & Grow
*Original Phase 3 growth epics, enriched with June 17 analysis.*

| Epic ID | Epic Name | Complexity | Priority | Status |
| :--- | :--- | :--- | :--- | :--- |
| **P3-E10** | Loyalty & Referral Reward Loop | L | P2 | ⬜ Not Started |
| **P3-E11** | CMS-Backed Blog | L | P3 | ⬜ Not Started |
| **P3-E12** | Bilingual SEO — Path-Based Language Routing | XL | P2 | ⬜ Not Started |
| **P3-E13** | Google Business Profile Booking Integration | M | P3 | ⬜ Not Started |
| **P3-E14** | Admin Calendar View | L | P3 | ⬜ Not Started |
| **P3-E15** | Data Retention & PIPEDA Right-to-Erasure | M | P2 | ⬜ Not Started |
| **P3-E16** | Dynamic Pricing Engine & Conversion Optimisation | L | P3 | ⬜ Not Started — *re-scope or drop: P3-E29 removed public pricing; at most an internal estimate tool* |
| **P3-E17** | Multi-Tenancy Schema Flag & ADR | S | P3 | ⬜ Not Started |
| **P3-E26** | Quote-First Booking System | XL | P2 | ⬜ Not Started — *public site already quote-first via P3-E29* |
| **P3-E40** | Sales Pipeline — lead owner (default Lauren; owner/manager/cleaner/lead/supervisor/contractor), stages New → Contacted → Site visit → Quote sent → Won/Lost, follow-up dates, 2 h / 1 h business-hours first-contact targets, lost reasons, FSM "My leads" callables & contractor role, pipeline analytics; front half of P3-E26, closes F11 | L | P1 | ✅ Merged PR #76 2026-11-23 (Strategy 3; awaiting rules deploy & backfill if pending) · [`projects/P3-E40.md`](projects/P3-E40.md) · [`plans/P3-E40_PLAN.md`](plans/P3-E40_PLAN.md) · [`reports/P3-E40-close-2026-11-23.md`](reports/P3-E40-close-2026-11-23.md) |
| **P3-E41** | One Master Solution, phase 1 — move FNC Landing (`rpdouglas/blurb`, fnc-reports) into this repo as `apps/ops` and into `freshnest-aa51e`; one office sign-in (Owner/Manager); Camelo stays the source until the FSM cutover; reverses FNC decision 0046 (option B + Strategy 2 approved 2026-11-23; launch plan streamlined 2026-12-03 — office-only launch `SCHEDULE_STAFF=off`, selective seed copy, `fnc-reports.web.app` retired, `deploy-ops.yml` auto-deploy enabled) | L | P1 | ✅ Completed 2026-12-05 (live on `ops.freshnestco.ca`, `blurb` `scheduleApi` deleted & `fnc-reports` Hosting disabled, `deploy-ops.yml` auto-deploy on `main`; 1-click GitHub archive of `rpdouglas/blurb` remaining in `HANDOFF.md` H11) · [`projects/P3-E41.md`](projects/P3-E41.md) · [`plans/P3-E41_PLAN.md`](plans/P3-E41_PLAN.md) · [`reports/P3-E41-close-2026-12-05.md`](reports/P3-E41-close-2026-12-05.md) · [`runbooks/ops-migration.md`](runbooks/ops-migration.md) · [ADR-022](decisions/ADR-022-merge-fnc-landing-into-fresh-nest.md) (Accepted) |
| **P3-E42** | Won Lead → Camelo Bridge — office-only callables (`prepareLeadForCamelo`, `pushLeadToCamelo`, `addCameloClientNote`, `updateCameloJobSiteNote`), returning-client matcher, OpenStreetMap Nominatim geocoding + rural fallback pin, cleaner-visible `jobSite.note` & office-visible `CLIENT` comment, WCAG AA bilingual `CameloSyncModal` & post-sync controls in `LeadDetailPanel`, `freshnest-dev` dry-run guard, `fake-camelo.ts` parity | M | P1 | ✅ Merged PR #81 2026-11-26 (Strategy 2; deployed to `main` `0d98895`; post-merge `CAMELO_TOKEN` verification in `HANDOFF.md` H12) · [`projects/P3-E42.md`](projects/P3-E42.md) · [`plans/P3-E42_PLAN.md`](plans/P3-E42_PLAN.md) · [`reports/P3-E42-close-2026-11-25.md`](reports/P3-E42-close-2026-11-25.md) |
| **P3-E43** | Admin Portal Modernization — standalone `AdminLayout` outside marketing `Layout`, grouped left sidebar + 5-item 48px phone bottom bar, live-first Admin Home ("Today" incl. Won→Camelo sync queue & Ops Hub handoff), exact `getCountFromServer` counters, lazy route chunks, deep-linkable records (`/admin/leads/:id`, `/admin/bookings/:id`, `/admin/agreements/:id`) + slide-over `AdminDetailDrawer` + alert email/SMS URLs, zero-dep `Ctrl/⌘-K` command palette, `lucide-react` ([ADR-023](decisions/ADR-023-lucide-react-icons.md) Accepted), closes `F20` | L | P1 | ✅ Completed 2026-12-01 (Strategy 2 & ADR-023; all unit, functions, ops & modernized `e2e-admin` Playwright suites passing) · [`projects/P3-E43.md`](archive/projects/P3-E43.md) · [`plans/P3-E43_PLAN.md`](archive/plans/P3-E43_PLAN.md) · [`reports/P3-E43-close-2026-12-01.md`](reports/P3-E43-close-2026-12-01.md) |
| **P3-E44** | Unified `ops.freshnestco.ca` App (Admin + Ops + FSM Harmonization) — 2-app architecture (`apps/customer` public on Tailwind v3 + `apps/ops` on Tailwind v4 in root workspaces harmonizing Admin + Ops + FSM via role-gated lazy shells, retiring `apps/fsm`, [ADR-024](decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) Accepted), strict TS + shell-only SW + dev-DB previews + light-only Fresh Nest theme, Camelo kept 100% live in Phase 1, unused legacy scheduling screens deleted, clean root URLs + safe PWA redirects, unified `/today` + `Ctrl/⌘-K` palette | XL | P1 | ✅ Completed 2026-12-06 (Strategy 2 & ADR-024; PRs #92, #93, #95, #97, #98, #99 + PR #100 CI/close; live verified on `www.freshnestco.ca`, `ops.freshnestco.ca`, `freshnest-fsm.web.app`) · [`projects/P3-E44.md`](projects/P3-E44.md) · [`plans/P3-E44_PLAN.md`](plans/P3-E44_PLAN.md) · [`reports/P3-E44-close-2026-12-06.md`](reports/P3-E44-close-2026-12-06.md) · [ADR-024](decisions/ADR-024-unified-ops-app-and-tailwind-v4.md) |
| **P3-E45** | Unified Business Home & Business-Domain Navigation (`ops.freshnestco.ca`) — above-the-fold `/today` Command Center (Quick Actions + 4 cross-domain KPI tiles, ONE unified `Needs attention` card with `Sales & Quotes` above Camelo `Paperwork`/`Yesterday`/`Coming up`, non-overlapping `Incoming Quotes` & `My Active Follow-Ups` with `EN`/`FR` pills & 1-tap `Call`, compact `Live Today`, Performance & Kudos below), unified business-domain sidebar with live count badges + collapsible Website/Admin sections, and 5-tab mobile bottom bar (`Today · Leads · Bookings · Schedule · Menu`) | M | P1 | ✅ Completed 2026-12-06 (Strategy 1 via `/grill-me` + `/goal`) · [`projects/P3-E45.md`](projects/P3-E45.md) · [`plans/P3-E45_PLAN.md`](plans/P3-E45_PLAN.md) · [`reports/P3-E45-close-2026-12-06.md`](reports/P3-E45-close-2026-12-06.md) |
| **P3-E47** | Employee Attendance & Absenteeism Tracker (`ops.freshnestco.ca`) — server-only `scheduleAttendance` collection & office-only `POST /api/attendance` route in `functions-ops` (single & multi-day up to 14d, duplicate `409` guard, soft-delete audit trail, auto `employeeEmail` capture), bilingual EN/FR **Team → Attendance** (`/attendance`) view with KPI strip, sortable per-cleaner summary (Absence rate for ≤90d windows, day-of-week chips, `Covered for others`, Watch/Flag badges), CSV export, Ontario ESA/PIPEDA privacy reminder, shared `LogAbsenceModal` quick-log entry points on `/today`, `/live`, `/schedule`, `/attendance`, `⌘K`, and Punctuality cross-link | M–L | P1 | ✅ Completed 2026-12-09 (Strategy 1 + rules approved via `/grill-me`) · [`projects/P3-E47.md`](projects/P3-E47.md) · [`plans/P3-E47_PLAN.md`](plans/P3-E47_PLAN.md) · [`reports/P3-E47-close-2026-12-09.md`](reports/P3-E47-close-2026-12-09.md) |
| **P3-E48** | Automated Timesheet Approval (`ops.freshnestco.ca`) — hybrid 1-click **"Approve X clean"** + Owner-toggleable hourly Cloud Scheduler sweep (`autoApproveTimesheets`, `0 8-21 * * *` `America/Toronto`, `Off` / `Dry-run` / `Live` modes, non-retroactive `liveEnabledAt` cutoff), shared pure rule engine (`packages/shared/src/domain/autoApprove.ts` synced to `functions-ops/src/shared/autoApprove.ts` with parity test): `±15 min` start/end/duration, `±5 min` multi-cleaner team spread (staggered-shift aware, whole-visit hold, already-approved partner participation), safety guards (checklists `<100%`, `!systemGenerated` human comments/notes, real `TimeCard`, direct `shiftId` link, overlaps, open/rejected/leave/On Call), Owner-only `scheduleSettings/autoApprove` & `autoApproveLastRun` (`403` for Managers), `scheduleChangeLog` audit trail, hold-reason pills, collapsible auto-approved summary, and bilingual `/today` activity bar | M–L | P1 | ✅ Completed 2026-12-09 (Strategy 1 approved via `/grill-me`) · [`projects/P3-E48.md`](projects/P3-E48.md) · [`plans/P3-E48_PLAN.md`](plans/P3-E48_PLAN.md) · [`reports/P3-E48-close-2026-12-09.md`](reports/P3-E48-close-2026-12-09.md) |
| **P3-E49** | Upcoming Week Capacity Report (`ops.freshnestco.ca`) — bilingual EN/FR **Schedule → Capacity** (`/schedule?view=capacity`, Operations sidebar & `⌘K` entries), defaulting to Next week (Mon–Sat, Sunday shown only when shifts exist), reusing `POST /api/shifts` (both published & unpublished `DRAFT`/`READY` + unassigned `OPENING` shifts consume capacity by default; live `All` / `Published only` / `Unpublished only` filter; `On Call` backup strip; `REJECTED`/non-cleaning roles excluded), shared pure lane-packing & start-window engine (`packages/shared/src/domain/capacity.ts` synced to `functions-ops/src/shared/capacity.ts` with parity test) for `8:00 AM – 3:00 PM` start window + `15 min` buffer + `1.5h / 2h / 3h / 4h` duration filter + `>10h/day` & `>44h/wk` advisory badges, Owner & Manager saved defaults in server-only `scheduleSettings/capacity` + temporary per-day `-`/`+` overrides, desktop timeline / mobile stacked cards, and EN/FR **"Copy open slots"** clipboard export | M | P1 | ✅ Completed 2026-12-09 (Strategy 1 approved via `/grill-me`) · [`projects/P3-E49.md`](projects/P3-E49.md) · [`plans/P3-E49_PLAN.md`](plans/P3-E49_PLAN.md) · [`reports/P3-E49-close-2026-12-09.md`](reports/P3-E49-close-2026-12-09.md) |
| **P3-E50** | Duplicate Partner Timesheet (`ops.freshnestco.ca`) — 2-click Draft duplication when one cleaner clocked in/out and a scheduled teammate forgot (`Duplicate for {Partner}` in **To approve** + `Duplicate {Partner}'s times` in **Scheduled but no timesheet**, including already-approved partner sources), pre-filled `<TimesForm>` safeguard for staggered shifts or `> teamSpreadMinutes` multi-partner spread, atomic `POST /api/timesheet-actions` `create` with `copiedFrom` (server-side Camelo overlap guard, `draftTimesheet`, automatic Camelo note, `scheduleChangeLog` attribution), P3-E47 `scheduleAttendance` amber `Absence logged` badge & warning, and `evaluateAutoApprove` Pass 2 overlap-matched partner coverage (`Waiting for…` → `Partner held: …` → `✓ Clean` once approved) | S–M | P1 | ✅ Completed 2026-12-10 (Strategy 1 approved after `/grill-me`) · [`projects/P3-E50.md`](projects/P3-E50.md) · [`plans/P3-E50_PLAN.md`](plans/P3-E50_PLAN.md) · [`reports/P3-E50-close-2026-12-10.md`](reports/P3-E50-close-2026-12-10.md) |
| **P3-E51** | Per-Cleaner Hourly Client Billing (`ops.freshnestco.ca`) — switched default hourly billing from `$75/visit-hr` (averaged) to `$37.50 per cleaner-hour` (summed cleaner-minutes rounded to nearest 15 min) across Client Hours, Invoicing, Universal CSV, and QuickBooks Online CSV (`Hours × Rate = Amount`), custom `hourly` rates per cleaner-hour, `flat` per-visit rates unchanged with per-cleaner stray clock-in detection (`<15 min` avg), and retroactive trends recalculation (`SNAPSHOT_VERSION = 3`) | S | P1 | ✅ Completed 2026-12-11 (Strategy 1 approved after `/grill-me`) · [`projects/P3-E51.md`](projects/P3-E51.md) · [`plans/P3-E51_PLAN.md`](plans/P3-E51_PLAN.md) · [`reports/P3-E51-close-2026-12-11.md`](reports/P3-E51-close-2026-12-11.md) |
| **P3-E52** | Desktop Navigation Redesign (`ops.freshnestco.ca`, Option B) — unified `navRegistry.ts`, 3-zone desktop sidebar (`264px` expanded / `68px` rail, `lg:min-h-[40px]` desktop density for zero scroll on 1440×900, strict `48px` `<1024px` touch & `16px` text everywhere), docked `⌘K` + `+ New` quick-create popover, `More · Site & Admin` click/Enter popover with Owner-only `Team & Roles` gating, portaled hover+focus rail tooltips, `localStorage` collapse + `[` shortcut, cache-fed zero-fetch `Hours & pay` / `Billing` badges, upgraded `OfficeCommandPalette` (Recent 5 + accent-insensitive FR + `scrollIntoView` + `myweek`), upgraded `HubTabs` (`48px`/`16px`/`rounded`), Skip-to-Content, and shell/FR cleanup | M | P1 | ✅ Completed 2026-12-11 (Strategy 1 approved after `/boost` audit) · [`projects/P3-E52.md`](projects/P3-E52.md) · [`plans/P3-E52_PLAN.md`](plans/P3-E52_PLAN.md) · [`reports/P3-E52-close-2026-12-11.md`](reports/P3-E52-close-2026-12-11.md) |
| **P3-E53** | Visit-Hours × Per-Cleaner-Rate Billing Refinement (`ops.freshnestco.ca`, refines P3-E51) — restored visit-average hours (`Visit.minutes = sum(each) / cleaners.length`) so Client Hours, Invoicing, and CSV/QuickBooks show house-visit duration (`2.00 h`), billed at `billedMinutes(visitMinutes) / 60 × (rate × cleaners)` (`$37.50/hr` solo, `$75/hr` for 2 cleaners, `$112.50/hr` for 3, `$150/hr` for 4; custom `hourly` scales identically; `flat` unchanged), crew-aware rate labels (`effectivePriceText`: `$75/hr (2 cleaners)` / `$37.50/cleaner/hr` on mixed days), and `SNAPSHOT_VERSION = 4` | S | P1 | ✅ Completed 2026-12-11 (Strategy 1 approved after `/grill-me`) · [`projects/P3-E53.md`](projects/P3-E53.md) · [`plans/P3-E53_PLAN.md`](plans/P3-E53_PLAN.md) · [`reports/P3-E53-close-2026-12-11.md`](reports/P3-E53-close-2026-12-11.md) |
| **P3-E54** | Camelo Replacement Wave A Foundation (`ops.freshnestco.ca` + `functions/` + `functions-ops/` + `packages/shared`) — **PR 1 (#121):** `ScheduleSource` adapter (`CameloSource` default) across all 10 `functions-ops` Camelo touchpoints, `scheduleSettings/source`, read-only `mirrorCameloNightly` (`02:00 America/Toronto` → GCS + `scheduleMirrorRuns/{date}`), pure `parity.ts` diff engine, `1h` (`60` min) capacity duration option, `export-camelo-history.mjs` CLI, and [ADR-025](decisions/ADR-025-native-schedule-architecture-and-camelo-cutover.md) Accepted; **PR 2:** `applyScheduleChange` (`W0-6`, Owner/Manager transactional callable with `expectedRev`/`rev`, `idempotencyKey`, and atomic `auditLog`), `F18` required `lastChange` in `firestore.rules`, `F15` byte-for-byte `firestore.dev.rules` sync + parity test, and explicit server-only rules for `scheduleMirrorRuns`, `scheduleParity`, and Wave B collections | L | P1 | ✅ Completed 2026-12-21 (Strategy 1: PR 1 #121 + PR 2) · [`projects/P3-E54.md`](projects/P3-E54.md) · [`plans/P3-E54_PLAN.md`](plans/P3-E54_PLAN.md) · [`reports/P3-E54-close-2026-12-21.md`](reports/P3-E54-close-2026-12-21.md) |
| **P3-E55** | Timesheet Date Editing (`ops.freshnestco.ca`) — native `<input type="date">` picker in `TimesForm` on edit across both **Payroll** and **Timesheet Review** (all editable states; automatic overnight rollover preserved), `functions-ops` `updateTimes` date-move guardrail relaxed from ±1d to ±31d, `Confirm` date diff + amber cross-period warning + shift-linked reminder (`referenceObject` added to `/api/timesheets`), and dual-period `scheduleChangeLog` visibility via storage-only `afterFromMs` (zero new composite indexes or rules changes) | S | P1 | ✅ Completed 2026-12-20 (Strategy 1 approved after `/grill-me`) · [`projects/P3-E55.md`](projects/P3-E55.md) · [`plans/P3-E55_PLAN.md`](plans/P3-E55_PLAN.md) · [`reports/P3-E55-close-2026-12-20.md`](reports/P3-E55-close-2026-12-20.md) |
| **P3-E29** | Remove Public Pricing & Discounts (quote follow-up) | M | P1 | ✅ Completed 2026-09-30 |
| **P3-E27** | Employee Onboarding System | XL | P1 | 🔄 In Progress — A1 ✅ 2026-06-21 · A2 ✅ 2026-06-22 · B1 ✅ 2026-06-22 · B2/C/D pending |
| **P3-E28** | Cleaner Suggestion & Auto-Assignment Engine v2 | L+M+S+M | P2 | ⬜ Not Started |

---

### Band D — Architecture & Technology Upgrades
*Structural refactors that accelerate all future development.*

| Epic ID | Epic Name | Complexity | Priority | Status |
| :--- | :--- | :--- | :--- | :--- |
| **P3-E18** | Shared Types Package (`packages/shared`) | M | P1 | ✅ Completed 2026-06-18 |
| **P3-E19** | Cloud Functions Domain Split | M | P2 | ✅ Completed 2026-06-22 |
| **P3-E20** | Firebase App Check | S | P1 | ✅ Completed 2026-06-18 |
| **P3-E21** | Firestore `withConverter()` Adoption | M | P2 | ✅ Completed 2026-06-22 |
| **P3-E22** | Pricing Web Worker | M | P2 | ⬜ Not Started — *depends on the P3-E16 decision (P3-E29: no public pricing)* |
| **P3-E23** | React 19 `useSuspenseQuery` & Suspense Boundaries | M | P3 | ⬜ Not Started |
| **P3-E24** | VitePress Documentation Site | M | P2 | ✅ Completed 2026-12-10 (Strategy 1 + [ADR-025](decisions/ADR-025-vitepress-internal-docs-site.md) Accepted — isolated `apps/docs/` built to `ops.freshnestco.ca/docs/`, split Admin/Ops guides + EN/FR Staff guides, `OfficeNav`/`⌘K`/`StaffShell`/`?` integration, SW `/docs/` bypass) · [`projects/P3-E24.md`](projects/P3-E24.md) · [`reports/P3-E24-close-2026-12-10.md`](reports/P3-E24-close-2026-12-10.md) |
| **P3-E25** | Storybook for `packages/ui` Primitives | M | P3 | ⬜ Not Started |

---

## Open Follow-Ups (from the 2026-10-27 reviews)
*Small items found while fixing the quote flow, CI and SEO. Not epics; pick up as hotfixes or fold into the epic named.*

| # | Follow-up | Owner | Source | Status |
| :--- | :--- | :--- | :--- | :--- |
| F1 | Finish business email setup — ✅ **Resend & Reply-To live 2026-11-14** (PRs #66, #70: domain verified, `OWNER_EMAIL` = 2 office Gmail addresses, client `Reply-To` = `hr.freshnest@gmail.com`, quote-alert `Reply-To` = customer). Remaining: Zoho inboxes (`hello@`, `hr@`) + switching `REPLY_TO_EMAIL` to `hello@` + `hr@` links (P3-E30) | Human (Zoho / DNS) | P3-E30 | 🟡 Partly done |
| F2 | Confirm `OWNER_PHONE` — owner alerts go to (613) 861-8812 unless `OWNER_PHONE` is set for Cloud Functions; that number must receive SMS | Human | HOTFIX-04 | ⬜ Open |
| F3 | Run the email backfill: `functions/scripts/backfill-lowercase-booking-emails.cjs` — dry run on `freshnest-dev`, then `(default)`; `--apply` on production needs human approval | Human + AI | HOTFIX-05 | ✅ 2026-10-28 — ran against `freshnest-dev` (12 scanned, 0 to lowercase) and `(default)` (4 scanned, 0 to lowercase) |
| F4 | Run **E2E (weekly)** and **Security Audit (daily)** once by hand (Actions → Run workflow) to confirm the new workflows | Human | ADR-014 | ⬜ Open |
| F5 | Repair the Playwright suite (15/31 failing per ADR-013), then a new ADR to make E2E a PR gate again | AI | ADR-013 / ADR-014 | ✅ 2026-10-28 — 29/29 on the emulators ([report](archive/reports/F5-close-2026-10-28.md)); PR #55 merged; back on PRs as a non-required trial ([ADR-019](decisions/ADR-019-e2e-on-emulators-pr-trial.md)); found HOTFIX-11 and a footer contrast failure (fixed) |
| F6 | Pre-render public pages at build time so non-JS crawlers (AI answer engines, social previews) get real content — needs an ADR + Phase A | AI | SEO-01 | ⬜ Open |
| F7 | Review-request emails link to `lilypad-freshnest.web.app` — move to `https://www.freshnestco.ca` (`functions/src/scheduled/reviews.ts`) | AI | SEO-01 | ⬜ Open |
| F8 | Optional: redirect `lilypad-freshnest.web.app` to `www.freshnestco.ca` in Firebase Hosting (canonicals already point to www) | Human (console) | SEO-01 | ⬜ Open |
| F9 | Confirm App Check is **enforced** for Firestore — the public quote form sends an SMS to any number entered (SMS-pumping risk); add a server-side rate limit if not | Human (console) + AI | Quote review | ⬜ Open |
| F10 | Referral codes are created for every quote request (active, never sent) — rethink when P3-E10 starts | AI | Quote review | → P3-E10 |
| F11 | Record quoted price, quote sent/accepted — no field holds them today | AI | Quote review | ✅ 2026-11-23 — shipped in P3-E40 (PR #76: `pipeline.quotedPriceCents`, `pipeline.quoteSentAt`, `pipeline.stage`) |
| F12 | Privacy policy promises 7-year retention and access/correction rights — nothing enforces them yet; also add the privacy officer's name if wanted (Law 25) | Human + AI | SEO-01 | → P3-E15 |
| F13 | Tighten the public `bookings` create rule with `keys().hasOnly([...])` | Human approval (rules) | Quote review | ⬜ Open |
| F14 | Quote form minimum date uses UTC (after ~8 pm ET it skips a day) and isn't checked server-side; owner email lacks the short `Ref #` | AI | Quote review | 🔄 Date fixed in P3-E38 PR 1 (Toronto date, E2E test); server-side check and `Ref #` still open |
| F15 | Re-sync `firestore.dev.rules` with production — dev still allows office staff-doc creates from the app (production blocked it in P3-E27-A2); one rules test fails against the dev file | Human approval (rules) + AI | P3-E35 | ⬜ Open |
| F16 | Optional service account so agent sessions can run admin scripts (Firebase Authentication Admin + Cloud Datastore User; env var `FRESHNEST_SA_JSON`); rules deploy through CI on merge (ADR-018) | Human (GCP console) | P3-E35 rollout | ⬜ Open |
| F17 | Remove the no-op `onStaffUpdatedTrigger` (its audit moved to `auditStaff`) with a one-off `firebase deploy --only functions --force` — the CI deploy is non-interactive and can't delete functions | Human (deploy) + AI | P3-E37 | ⬜ Open |
| F18 | P3-E37 PR 3: make the `lastChange` stamp **required** on app saves (end of the tolerant period, ~2 weeks after PR 1 deployed 2026-10-28) | AI + human approval (rules) | P3-E37 | ⚠️ Overdue (target ~2026-11-11 — ready to schedule) |
| F19 | `submitReview` also updates the job (`reviewSubmitted: true`), but the jobs rules only let the office or the assigned cleaner update — a signed-out reviewer's update is likely denied (pre-existing; the review itself is saved). Move the flag to a server trigger on review create | AI | P3-E37 review | ⬜ Open |
| F20 | Regenerate the admin **desktop** screenshot baselines where they were made (`npm run test:admin-visual -- --project=desktop --update-snapshots`, then review): they already mismatch on the Codespace (text rendering), and the F5 footer colour changes them | Human (or AI on the baseline machine) | F5 | ✅ 2026-12-01 — closed by P3-E43: brittle desktop pixel snapshots replaced with behavioural, `@axe-core/playwright`, responsive overflow (`360px`/`768px`/`1280px`), `?tab=` redirect, deep-link, and Manager role-isolation tests in `apps/customer/e2e-admin/admin.spec.ts` |
| F21 | E2E PR trial ended ~2026-11-11: review the `e2e` check on PRs; if no failures without a code cause, write the follow-up ADR making it required (ADR-019 §5) | AI + human approval | F5 / ADR-019 | ⚠️ Overdue (trial ended ~2026-11-11 — ready for review ADR) |
| F22 | Run `functions/scripts/migrate-money-to-cents.cjs`: dry run, then `--apply` on `freshnest-dev`; dry run on `(default)`, then `--apply` with approval. Apps read the old dollar fields as cents until then | Human | P3-E38 PR 2 | ✅ 2026-10-28 — converted 5 documents in `(default)` (0 needed in `freshnest-dev`), then stripped legacy dollar fields with `--strip-legacy --apply` |
| F23 | P3-E38 clean-up PR after F22: remove the dollar fields (`estimatedPrice`, `amount`, `monthlyEarningsLimit`, `currentMonthEarnings`, `earningsHistory[].total`, old policy keys), the legacy normalizers, and `currentMonthEarnings` from the protected rules list | AI + human approval (rules) | P3-E38 PR 2 | ✅ 2026-10-28 — legacy dollar fields, normalizers, transitional field deletes, and `currentMonthEarnings` rules entry removed |

---

## Historical Sprint Sequencing (June 2026 Baseline — Superseded)

> **Note:** Sprints 1–5 below reflect the original Master Plan v4 execution. Active sequencing from October 2026 onward follows the **Unified Programme Roadmap (One Master Solution × FSM Waves)** at the top of this file and [`HANDOFF.md`](HANDOFF.md) §3. Remaining legacy items from Sprints 6–10 (`P3-E27` B2/C/D, `P3-E10`–`P3-E17`, `P3-E22`–`P3-E28`) are folded into Phases 2–4 or marked for re-scope above.

| Sprint | Weeks | Epics |
| :--- | :--- | :--- |
| Sprint 1 | 1–2 | ✅ P3-E7 (P0 bug fix), P3-E18 (shared types), P3-E20 (App Check), P3-E5 (CI/CD) |
| Sprint 2 | 2–5 | ✅ P3-E1 (Stripe — XL), P3-E9 (remove mocks), P3-E4 (observability) |
| Sprint 3 | 5–7 | ✅ P3-E3 (admin booking), P3-E8 (server-side filters), P3-E2 (code splitting) |
| Sprint 4 | 7–9 | ✅ P3-E6 (accessibility) · ⬜ P3-E15 (PIPEDA erasure) and P3-E17 (multi-tenancy flag) not started (corrected 2026-10-27: no code or close report) |
| Sprint 5 | 9–11 | ✅ **P3-E27-A1** (P0 PIPEDA), **P3-E27-A2** (P0 race condition), P3-E19 (functions split), P3-E21 (converters) |
| Sprint 6 | 11–14 | ✅ P3-E27-B1 (welcome email) · P3-E27-B2 (background check consent), P3-E22 (pricing worker), P3-E17 (schema flag) |
| Sprint 7 | 14–18 | P3-E27-C1 (consent sequence), P3-E27-C2 (employee profile), P3-E27-D1 (staff panel) |
| Sprint 8 | 18–22 | P3-E27-C3 (training/WHMIS), P3-E27-D2 (probation), P3-E27-D3 (offboarding), P3-E10 (referral loop), P3-E15 (PIPEDA erasure) |
| Sprint 9 | 22–27 | P3-E26 (quote-first — XL), P3-E28 Stage 1 (suggestion engine) |
| Sprint 10 | 27–34 | P3-E11 (CMS blog), P3-E12 (bilingual SEO — XL), P3-E13 (GBP), P3-E14 (calendar), P3-E16 (dynamic pricing), P3-E28 Stages 2–4, P3-E23 (Suspense), P3-E24 (VitePress), P3-E25 (Storybook) |

---

## Open Decisions (ADR Required Before Blocking Epic Starts)

| # | Decision | Blocks | Recommendation |
| :--- | :--- | :--- | :--- |
| D3 | Blog CMS: Firestore-backed vs. headless | P3-E11 | **Firestore-backed** |
| D4 | Bilingual routing: `/fr/` prefix vs. subdomain | P3-E12 | **Path prefix** |
| D8 | Web Worker for pricing engine | P3-E16 | **Yes** |
| D9 | VitePress scope: admin-only vs. public help centre | P3-E24 | ✅ Resolved 2026-12-10 via [ADR-025](decisions/ADR-025-vitepress-internal-docs-site.md) (Internal team first at `ops.freshnestco.ca/docs/`) |
| D10 | Storybook: single monorepo instance vs. per-app | P3-E25 | **Single monorepo instance** |
| D11 | Quote-first ADR: web-first PDF, deposit model, token design | P3-E26 | Write ADR before any code |
| D12 | Auto-scheduling: autonomy table format and storage | P3-E28 | `schedulingConfig` Firestore document |

---

## AGY 3-Phase Gate Reminder

Before commencing any epic:
1. Create `docs/projects/[epic_id].md` from the v3 plan spec (JIT — create at Phase A start).
2. Generate 3-strategy plan in `docs/plans/[epic_id]_PLAN.md`.
3. **HALT. Wait for human approval.**
4. Execute approved strategy; run Brand_Auditor, Data_Steward, Linguistic_Auditor; `npm run build && npm run lint`.
5. Write `docs/reports/[epic_id]-close-YYYY-MM-DD.md`; mark epic ✅ here; update `firestore-schema.md` if schema changed.
