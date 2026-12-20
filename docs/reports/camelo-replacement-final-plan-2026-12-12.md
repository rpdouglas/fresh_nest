# Camelo Replacement — Verified Review & Final Plan (`ops.freshnestco.ca`)

**Date:** 2026-12-12 · **Status:** Approved planning baseline (no application code modified; Camelo stays 100% live while we build and test)  
**Synthesizes & reconciles:**
- [`camelo-replacement-gap-report-2026-12-05.md`](camelo-replacement-gap-report-2026-12-05.md) (written on `feat/P3-E44-pr1-ops-groundwork` before `P3-E44`–`P3-E53` shipped)
- [`camelo-replacement-recommendation-2026-12-12.md`](camelo-replacement-recommendation-2026-12-12.md) (competitor research + owner decisions)
- Code-level verification of `apps/ops/`, `functions-ops/`, `functions/`, `packages/shared/`, `firestore.rules`, `docs/COMPLIANCE.md`, and `docs/design-system.md`

---

## 0. Hard Operating Rule: Keep Camelo 100% Live While Building & Testing

**Zero disruption to live operations during Waves A, B1, and B2:**
- Camelo remains the live system of record for scheduling, cleaner mobile clock-in/out, timesheets, and payroll throughout Wave A and Wave B1.
- Every Wave A mirror, parity job, and `ScheduleSource` adapter defaults to **`CameloSource`** (`scheduleSettings/source`) so all 17 live `ops.freshnestco.ca` views behave identically while native data is built and verified underneath.
- In Wave B2a, the native scheduler writes through to Camelo (mirroring `P3-E42`'s dry-run-guarded pattern on `freshnest-dev`) so cleaners and payroll stay untouched while the office validates the native board.
- Camelo is only turned off in **Wave C** after **2 consecutive Friday–Thursday pay weeks** match with zero unexplained variance — followed by an 8-week read-only fallback on 1–2 admin seats (~$250–$300 total).

---

## 1. Confirmed Owner Decisions (2026-12-12)

| # | Decision | Confirmed Answer | Impact on Plan |
|---|---|---|---|
| 1 | **Camelo pricing & contract** | **$100/mo + $25/user × 10 users = $350/mo ($4,200/yr)**, month-to-month | No contract lock-in; 8-week read-only fallback costs ~$700 at 10 users or **~$250–$300** if dropped to 1–2 admin seats |
| 2 | **Camelo shift API** | **Can create and update shifts** | Enables Wave B2a write-through bridge so Camelo stays live while native scheduling is tested in production |
| 3 | **Replacement scope** | **Full replacement** inside `ops.freshnestco.ca` | Full Wave A → B1 → B2 → C roadmap |
| 4 | **Geofence** | **Flag only** (250 m default, never block; no photo geo) | Out-of-radius punches save with a flag + reason prompt; formal ADR reconciles no-photo-geo against legacy P11 wording |
| 5 | **Cleaner login** | **Magic link** | Firebase Auth email-link sign-in + non-PII iOS Home Screen PWA handoff (zero PII in `localStorage` per `docs/COMPLIANCE.md`) |
| 6 | **Shift & pay rules** | **No 3-hour reporting-pay rule; 1-hour minimum shift** | Drop 3-hour flag; keep 44 h/wk OT; set validator minimum to `60` min and add `60` min pill to Capacity (`capacity.ts`) |
| 7 | **Team announcements** | **Build** | Lightweight bilingual office-to-crew announcements + read-acknowledgement feed in `/me/*` (no full DMs/chat) |
| 8 | **Per-person pay rates** | **Yes** | Store per-person pay rates (integer cents per ADR-020, versioned/immutable snapshots for P12) on `staff`/`employees` for payroll calculation/export |

---

## 2. Review of Earlier Reports & Code-Level Corrections

### What changed since Dec 5 (now stale in the Dec 5 report)
Ten epics shipped between Dec 5 and Dec 12 (`P3-E44`, `P3-E45`, `P3-E47`, `P3-E48`, `P3-E49`, `P3-E50`, `P3-E51`, `P3-E52`, `P3-E53`, `P3-E24`):
- `apps/fsm` is retired (`hosting/fsm-redirect`) and legacy `DispatchBoard` is deleted (`docs/HANDOFF.md:30`).
- Automated timesheet approval (`P3-E48`), partner timesheet duplication (`P3-E50`), Attendance (`P3-E47`), Capacity (`P3-E49`), and per-cleaner visit-hour billing (`P3-E51`/`P3-E53`, `apps/ops/src/lib/billing.ts`) are all live.
- Ops now has **17 views** (`apps/ops/src/reports.ts:3-49`): `attendance` and `capacity` are fully bilingual, `dashboard` (`/today`) is partially bilingual (CRM cards use `t()`, legacy Camelo attention strings remain EN in `DashboardView.tsx:3-44`), and 14 legacy views remain EN-only.

### Four high-value items preserved from Dec 5
1. **Pre-cancellation full Camelo historical export** (3-year Ontario ESA hours retention; 7-year invoice retention).
2. **Explicit "Schedule changed" cleaner alert** on publish/edit/cancel (acceptance criterion of `W2-1`/`W2-2`).
3. **Real-device iOS + Android PWA pilot gate** before cutover.
4. **Team announcements + acknowledgement feed** (confirmed `build` above).

### Critical deep-dive findings caught in the codebase

| # | Area | What the code actually shows | Required action |
|---|---|---|---|
| 1 | **3 cleaner PWA offline & session blockers** | 1. `apps/ops/src/components/useEditor.tsx:39-63` stores sessions **only in `sessionStorage`** and never listens to `onAuthStateChanged` — closing the PWA wipes the login.<br>2. `useEditor.tsx:91-111` runs a 59-min timer calling `refreshFirebaseToken()`; if offline in Akwesasne/Snye, it calls `expire(EXPIRED)` and logs the cleaner out.<br>3. `apps/ops/src/Root.tsx:14` lazy-loads `StaffShell`, while `apps/ops/src/lib/serviceWorker.ts:22-55` precaches only entry shell assets with **zero runtime caching** for `/assets/*` — cold offline launches hit `ChunkLoadError`. | **Wave B1 hard prerequisites:** wire `onAuthStateChanged`, never log out on offline token refresh failure, runtime-cache visited `/assets/*` chunks (never fetching office chunks), and build an iOS Safari→PWA magic-link handoff that stores zero PII in `localStorage` (`docs/COMPLIANCE.md`). |
| 2 | **Cleaner role claim routing** | `apps/ops/src/lib/firebase.ts:32` & `SignInGate.tsx:22-24` recognize only `'owner' \| 'manager' \| 'contractor' \| 'staff' \| 'supervisor'`. Unprovisioned magic-link users fall through to `/api/whoami` → `403`. | Standardize cleaner claims on `staff` / `supervisor` (with Lead/Cleaner title on `staff`/`employees`) and show a clear bilingual unprovisioned message. |
| 3 | **Full `functions-ops` Camelo surface (10 touchpoints, not 5)** | `functions-ops/src/core.ts:77-102` touches Camelo in **10 places**: `/api/shifts`, `/api/timesheets`, `/api/timesheet-review`, `/api/live`, `/api/timesheet-actions`, `/api/my-week`, `/api/visit-photos` (`SHIFT_PEOPLE`), `/api/attendance` (`PeopleCache`), `/api/whoami` & `requireStaff`, plus `/api/clock` and scheduled `autoApproveTimesheets`. | `ScheduleSource` adapter must cover **people lookup** and **visit ownership** alongside shifts/timesheets/actions, and `autoApproveTimesheets` must flip onto `NativeSource` in Wave C. |
| 4 | **`functions-ops/` Wave C boundary** | `functions-ops` also hosts **12 non-Camelo Firestore-backed `/api/*` routes**. Deleting `functions-ops/` mid-cutover would force rewriting all 12. | In Wave C, delete `CameloSource`, `CAMELO_TOKEN`, `SCHEDULE_STAFF`, `c1.` sessions, `routes/clock.ts`, and `scheduleCleanerTokens`. Keep `scheduleApi` as the thin `/api/*` BFF; consolidate `functions-ops/` into `functions/` post-cutover once `firebase-admin` versions align. |
| 5 | **Fallback cost math correction** | Dec 12 §4.1 listed 8-week fallback at "$2,800". | Actual math: $350/mo × 2 months = **$700**, or **$250–$300 total** at 1–2 admin seats. |
| 6 | **1-hour shift & legacy guardrails** | `capacity.ts:50` has `[90, 120, 180, 240]` (missing `60`); `scheduling.ts:98-109` defaults to `2` h with no `>= 60 min` guard; `functions/src/scheduled/renewals.ts` still runs daily on `bookings`; `firestore.rules:39-43` still has tolerant `lastChangeOk()` (`F18`), `jobs` allows client writes (`W0-6`), and `firestore.dev.rules` is out of sync (`F15`). | Add `60` min to capacity + validator; disable `onDailyRecurringRenewal` when `series` launches; close `F18`, `F15`, and `W0-6` in Wave A. |

---

## 3. Final Phased Replacement Plan (Waves A → B1 → B2 → C)

Every epic follows the AGY 3-phase gate (`Phase A` spec + 3-strategy plan + human approval → `Phase B` build/audit/test → `Phase C` close + persona test).

### Step 0 — Discovery, Shift-API Spike & Cutover Checklist (1–2 weeks, zero prod risk)
- **Camelo Usage Inventory:** 30-min walkthrough with Lauren & Ryan + 3-question cleaner poll covering every Camelo feature actually used.
- **2-Day Camelo Shift-Mutation API Spike:** Confirm exact GraphQL mutations & required inputs (`createShift`, `updateShift`, `cancelShift`/`deleteShift`, publish state, `assigneeId`, `jobSiteId`, `clientId`, `groupId`, `scheduleId`, `breakDuration`, recurring support, rate limits) via `docs.camelohq.com` or Camelo support.
- **Close Remaining Open Items:** Confirm payroll export tool format (QuickBooks Payroll / Wagepoint / manual) and open `HANDOFF.md` H6/H13 rules (break billing, public-holiday pay, contractor status, deep/move-out/post-construction/organizing rates, Cornwall Island/Akwesasne/Snye drive times, emergency backup contact).
- **Deliverables:** Signed-off **Cutover Checklist** + new ADR (*Native Schedule Data Model, Time Events & Write-Through Strategy*).

### Wave A — Data Spine, Nightly Mirror & Adapter Foundation (`P3-E54`, ~4–6 weeks)
- **Close Wave 0 Gates:** Ship `F18` (required `lastChange`), `F15` (re-sync `firestore.dev.rules`), and `W0-6` (`applyScheduleChange` single server-side callable in `functions/` with `rev` optimistic concurrency + audit trail; server-only rules on new schedule/time collections).
- **Nightly Camelo Mirror & Historical Archive (`W2-9` part 1):** Nightly read-only snapshot of Camelo clients, sites, users, shifts, and timesheets into Firestore/GCS + one-time full historical export (3-yr ESA / 7-yr invoice retention). **Camelo untouched.**
- **Master Records (`W1-1`, `W1-2`, `W1-3`):**
  - Native `clients` (stable `clientId`, `cameloClientId`, `legacyClientKey`, separate payer, integer-cent rates), `sites` (geocoded via `schedulePlaces`, restricted access notes, `cameloSiteId`), and `staff`/`employees` extended with `cameloEmployeeId`, `employeeEmail`, **per-person hourly pay rate in integer cents** (versioned/immutable rate snapshots), transport mode, start location, and titles/skills.
  - Idempotent Camelo importer + office dedupe/review UI.
- **`ScheduleSource` Adapter & Parity Engine:**
  - `ScheduleSource` interface in `functions-ops` covering **shifts, timesheets, timesheet actions, people lookup, visit ownership, and `autoApproveTimesheets`**, gated per view by `scheduleSettings/source` (**`CameloSource` default — zero change to live ops**).
  - Nightly `parity/{date}` diff job comparing Camelo vs. native data.
- **Exit Gate:** Idempotent re-import; all active Camelo employees & clients mapped; nightly mirror + historical archive running; `applyScheduleChange` & rules green on emulator tests; live Camelo ops 100% unchanged.

### Wave B1 — Bilingual Cleaner PWA, Announcements, Offline Hardening & Native Time Pilot (~5–7 weeks)
- **Fix PWA Offline & Auth Blockers:** `onAuthStateChanged` persistence, offline-safe JWT refresh, visited `/assets/*` runtime caching in `serviceWorker.ts`, and PIPEDA-compliant iOS magic-link handoff (zero PII in `localStorage`).
- **Bilingual Cleaner Workspace (`/me/*`, EN/FR, 48 px/16 px, P10 icon-first, P11/P14 FR):**
  - `/me/week` & `/me/jobs/:id`: My day/week, tap-to-navigate, restricted access notes, shift confirm/decline.
  - **Time Clock (`W3-1`, `W3-2`):** Append-only `timeEvents` (`on_the_way`, `arrive`, `depart`, `break_start`, `break_end`, `correction`) with `serverAt`, `deviceAt`, `lat/lng/accuracyM`, idempotent `clientEventId`. **Flag-only 250 m geofence** + reason prompt. IndexedDB offline queue + `navigator.storage.persist()` + pending-upload badge.
  - **Checklists & Photos (`W3-3`, `W3-4`):** Required/optional checklist tick-off; compressed photo uploads (resilient to 30+ queued photos, EXIF-stripped, no photo geo).
  - **Availability & Time Off (`W1-4`):** Four-state availability preserving P9 Mike's private blocked windows (hidden, not greyed); Ontario leave-type requests + office approval inbox.
  - **Team Announcements & Acknowledgements:** Office broadcast (EN/FR) + cleaner read-acknowledgement feed in `/me/*` (confirmed `build`).
- **Derived Timesheets & Unified Notifications (`W3-8`):** Derive native `timesheets` from `timeEvents` feeding existing P3-E48 `autoApprove` + P3-E50 partner duplication; one `notify()` (SMS primary, email, optional web push) with CASL consent, quiet hours, delivery log, and `/today` failure alert.
- **Exit Gate (1-Crew Real-Device Pilot, 2 Pay Weeks):** Dual-run 1 crew (incl. FR cleaner P11/P14) on real iOS + Android phones alongside Camelo; native pilot hours match Camelo to the minute; cold offline launch + 30 queued photos upload on reconnect; magic-link proven on iOS Home Screen.

### Wave B2 — Native Office Scheduler with Write-Through to Camelo (~7–10 weeks; overlaps late B1)
- **Shared Validator & Capacity Update (`W2-3`, `W2-4`):** Pure `validateAssignment()` in `packages/shared/src/domain/` with coded errors + fix hints: **minimum 60 min shift**, non-overridable overlap (HOTFIX-08), 10 h/day max, 44 h/wk OT, ODSP/OSAP `EARNINGS_CAP` (P7/P13), P9 private blocked windows, `TIME_OFF`, `CLIENT_WINDOW`, and Akwesasne/Snye/Cornwall Island drive-time override table (no 3-hour rule). Add `60` min pill to `capacity.ts`.
- **Native Visits, Multi-Cleaner Assignments & Recurring Series (`W2-1`, `W2-2`, `W2-5`, `W2-7`):** `visits` + `assignments/{employeeId}`, recurring `series` (8-week horizon, *this / this & following / whole series* edit scopes, 15-min undo) replacing `onDailyRecurringRenewal`, week-by-cleaner drag-and-drop board + "Needs attention" rail + "Fit it for me" Spotfinder + explicit **"Schedule changed" cleaner alerts**, open shifts (`/me/shifts`) + eligibility-filtered swaps/hand-offs (`W2-8`), e-agreement → series activation (`W3-10`).
- **Write-Through Bridge (B2a):** Reuse `cameloClient.ts` pattern (never auto-retry mutations, `freshnest-dev` dry-run guard, `scheduleChangeLog` audit, `/today` failure alert) so every validated native shift save pushes to Camelo while Camelo stays live for cleaners & payroll. Single-writer discipline + nightly drift detection.
- **Exit Gate:** Lauren builds and runs live weekly schedules natively in Fresh Nest (writing through to Camelo) with zero unexplained drift; all validator codes unit-tested; P7–P16 persona acceptance tests pass.

### Wave C — Report-by-Report Switch, 2-Pay-Week Gate & Camelo Retirement (~4–6 weeks + 2-week gate)
- **Flip All 17 Views + `autoApproveTimesheets` onto `NativeSource`** via `scheduleSettings/source` one by one (adding EN/FR `t()` keys to the 14 remaining EN-only views + legacy `/today` strings as each flips), including per-person pay-rate payroll export.
- **Roll All Crews onto Native Time Capture** with bilingual 2-page quick cards + 15-min walkthroughs.
- **2-Pay-Week Parity Gate:** **2 consecutive Friday–Thursday pay weeks** (avoiding DST transitions and stat holidays) with **0-minute unexplained variance** on both `PayrollView` and `InvoicingView` totals. Rehearse rollback and backup restore.
- **Retire Camelo:** Stop write-through push → final ESA/CRA historical export → drop Camelo to 1–2 admin seats for 8-week read-only fallback (~$250–$300) → cancel Camelo ($4,200/yr saved) and delete `CameloSource`, `CAMELO_TOKEN`, `SCHEDULE_STAFF`, `c1.` sessions, `routes/clock.ts`, and `scheduleCleanerTokens`.
