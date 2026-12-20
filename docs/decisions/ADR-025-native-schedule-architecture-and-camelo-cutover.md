# ADR-025: Native Schedule Architecture, Write-Through Transition & Camelo Cutover

- **Status:** Proposed (2026-12-12, awaits PR merge / human acceptance)
- **Date:** 2026-12-12
- **Extends:** [ADR-020](ADR-020-money-and-time-conventions.md), [ADR-022](ADR-022-merge-fnc-landing-into-fresh-nest.md), [ADR-024](ADR-024-unified-ops-app-and-tailwind-v4.md)
- **Context:** [`docs/reports/camelo-replacement-final-plan-2026-12-12.md`](../reports/camelo-replacement-final-plan-2026-12-12.md) · [`docs/projects/P3-E54.md`](../projects/P3-E54.md)

---

## Context

Fresh Nest Co. runs live scheduling, cleaner clock-in/out, and timesheets on Camelo ($100/mo + $25/user × 10 users = $350/mo = $4,200/yr, month-to-month), while `ops.freshnestco.ca` (`apps/ops` + `functions-ops`) already owns the 17 operational reports, automated timesheet approval (`P3-E48`), capacity engine (`P3-E49`), partner duplication (`P3-E50`), attendance (`P3-E47`), and per-cleaner visit-hour billing (`P3-E51`/`P3-E53`).

To replace Camelo cleanly without risking live schedules, cleaner daily habits, or weekly payroll, we need explicit architectural decisions governing the Wave A → B1 → B2 → C transition.

---

## Decision

1. **Keep Camelo 100% live while building and testing (Waves A–B2).**
   - All 10 Camelo touchpoints in `functions-ops` route through a `ScheduleSource` adapter (`functions-ops/src/source.ts`), gated per route by server-only `scheduleSettings/source` and defaulting to **`CameloSource`**.
   - A nightly read-only mirror (`mirrorCameloNightly`, `02:00 America/Toronto`) snapshots the active window (prior 14d + next 28d) into private GCS (`freshnest-aa51e-camelo-mirror`) with run metadata in server-only `scheduleMirrorRuns/{YYYY-MM-DD}`.
   - A read-only operator CLI (`scripts/ops-migration/export-camelo-history.mjs`) archives full historical Camelo shifts/timesheets to satisfy Ontario ESA (3-year hours) and CRA (7-year invoice) retention before cancellation.

2. **Write-through native scheduler (Wave B2a).**
   - Because Camelo's GraphQL API supports shift creation and updates, Wave B2a's native scheduler validates and persists visits/assignments natively in Firestore via one server-side callable (`applyScheduleChange` with `rev` optimistic concurrency), then pushes the change to Camelo (reusing `P3-E42`'s dry-run-guarded, never-auto-retried mutation pattern).
   - Cleaners and payroll remain untouched on Camelo until the Wave C cutover gate passes.

3. **Cleaner PWA (not native app) with offline & auth hardening (Wave B1).**
   - **Location:** Recorded only at check-in and check-out (foreground GPS). Geofence (250 m default) is **flag-only with reason prompt — never blocks**. Visit photos store **no photo GPS** (reconciling `visit-photos.ts` and simplifying Ontario electronic-monitoring compliance).
   - **Sign-in:** Firebase Auth **magic link**, with `onAuthStateChanged` session persistence, offline-safe JWT refresh, visited `/assets/*` service-worker runtime caching (never fetching office chunks), and an iOS Home Screen handoff that stores **zero PII in `localStorage`** (`docs/COMPLIANCE.md`).
   - **Notifications:** SMS (Twilio) is the guaranteed primary channel; web push is optional/additive.
   - **Team communication:** Build a lightweight bilingual office-to-crew **announcements + read-acknowledgement feed** in `/me/*` (no full DMs/chat).

4. **Confirmed shift & pay rules.**
   - **Minimum shift length:** `60` minutes (`1h` added to `CAPACITY_DURATION_OPTIONS` and enforced by the Wave B2 validator).
   - **Ontario ESA rules:** Keep `44 h/week` overtime check; **do not** apply the 3-hour reporting-pay rule.
   - **Per-person pay rates:** Store versioned per-person hourly pay rates in integer cents (ADR-020) on `staff`/`employees` for payroll calculation and export.

5. **Wave C cutover gate & `functions-ops/` boundary.**
   - Cutover requires **2 consecutive Friday–Thursday pay weeks** with `unexplainedCount === 0` in `packages/shared/src/domain/parity.ts` across both `PayrollView` and `InvoicingView` totals, followed by an 8-week read-only Camelo fallback on 1–2 admin seats (~$250–$300 total).
   - In Wave C, delete `CameloSource`, `CAMELO_TOKEN`, `SCHEDULE_STAFF`, `c1.` sessions, `routes/clock.ts`, and `scheduleCleanerTokens`. Keep `scheduleApi` as the thin `/api/*` BFF hosting the 12 non-Camelo Firestore routes; consolidate `functions-ops/` into `functions/` as a separate post-cutover cleanup once `firebase-admin` versions align.

---

## Consequences

- **Positive:** Zero risk to live Camelo operations during Waves A–B; all 17 existing ops views flip over without being rewritten; months of nightly mirror & parity history accumulate before cutover; $4,200/yr saved once Camelo is retired.
- **Trade-off:** Maintaining the temporary Wave B2a write-through bridge adds bounded short-term code that is deleted in Wave C.
