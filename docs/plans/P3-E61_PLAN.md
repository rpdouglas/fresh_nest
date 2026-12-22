# P3-E61 Plan — Wave B2b: Camelo Write-Through Bridge, Open Shifts/Hand-Offs & E-Agreement → Series Activation

**Epic:** [`projects/P3-E61.md`](../projects/P3-E61.md) · **Status:** ✅ Completed (2026-12-22 — Strategy 1: PR 1 #134 + PR 2)  
**Created:** 2026-12-22 · **Personas:** P12 Lauren, P16 Ryan, P9 Mike, P7 Carla, P13 Marcus, P11 Brenda, P14 Sylvie, P10 Ahmed  
**Operating Rule:** Write-through defaults to `off` in prod and is **forced `dry_run`** on `freshnest-dev`.

---

## Strategy 1 — Phased 2-PR Delivery: PR 1 (Pure `writeThrough.ts` / Drift Engine, Write-Through & Open-Shifts Callables, Rules & Schema) & PR 2 (Bilingual `/planner` Write-Through & Agreement Pre-fill, `/me/week` Open Shifts & Hand-Offs, `/today` Alert & Phase C Close) *(Recommended)*

### Summary
Follow our proven 2-PR cadence (`P3-E54`–`P3-E60`):
- **PR 1 — Pure Domain, Server Callables, Rules & Schema:**
  1. **Shared Pure Domain (`packages/shared/src/domain/writeThrough.ts` + `writeThrough.test.ts`):**
     - `WriteThroughMode`, `WriteThroughSettings`, `VisitCameloSyncState`, `resolveEffectiveWriteThroughMode()` (always `dry_run` on `freshnest-dev`), and `computeScheduleDrift()` comparing native published visits vs Camelo shifts.
  2. **Cloud Functions (`functions/`):**
     - `functions/src/callable/writeThrough.ts` + `functions/test/writeThrough.test.ts`: `setWriteThroughMode` (Owner-only) and `pushVisitToCamelo` (Owner/Manager, zero mutation retries, `freshnest-dev` dry-run guard, stamps `visits/{id}.cameloSync` + `auditLog`).
     - `functions/src/callable/openShiftsNative.ts` + `functions/test/openShiftsNative.test.ts`: `listNativeOpenShifts` (strict `validateAssignment()` zero-hard-block & zero-warning filter; hides P9 Mike blocked windows & ODSP/OT overages), `claimNativeOpenShift` (transactional self-claim), `requestShiftHandoff`, and `releaseVisitToOpenShifts` (Owner/Manager).
     - Update `functions/src/callable/cleanerWeek.ts`: merge assigned native `visits` into `getMyCleanerWeek` alongside Camelo shifts so cleaners can see claimed native shifts in `/me/week`!
  3. **Security Rules & Schema (`firestore.rules`, `firestore.dev.rules`, `firestore-rules.test.ts`, `docs/firestore-schema.md`):**
     - Allow office read on `scheduleSettings/writeThrough` (`allow read: if isOffice(); allow write: if false;`), keeping `firestore.dev.rules` byte-for-byte identical (`F15`).
     - Document `scheduleSettings/writeThrough`, `visits.cameloSync`, and `visits.handoffRequestedBy` in `docs/firestore-schema.md`.
- **PR 2 — Bilingual Office & Cleaner UI, E-Agreement Activation, `/today` Alert & Phase C Close:**
  1. **Office `/planner` & E-Agreement Activation:**
     - Add Owner-only Write-Through mode bar (`Off` / `Dry-run` / `Live`), per-visit sync status pill + **Push / Retry Camelo** button, **Hand-off requested** badge + **Release to Open Shifts** button, and `?fromAgreement={agreementId}` auto-prefill in `AdminPlannerPage.tsx`.
     - Add 48 px **"Activate in Scheduler"** button on signed agreements in `AgreementDetailPanel.tsx`.
     - Add `failedCameloSyncs` alert row in `useTodayCrmData.ts` & `SalesAttentionGroup.tsx`.
  2. **Cleaner `/me/week` Open Shifts & `/me/jobs/:id` Hand-Off:**
     - Add **My Schedule** | **Open Shifts** sub-tabs inside `MyWeekPage.tsx` with eligible count badge and 48 px **Claim shift** button.
     - Add 48 px **Request hand-off** button on native visits in `JobDetailPage.tsx`.
  3. **Symmetric EN/FR copy (`en.json`, `fr.json`) + unit tests + Phase C close docs.**

### Files Changed

**PR 1 — Domain, Callables, Rules & Schema:**
- `packages/shared/src/domain/writeThrough.ts` *(new)*, `writeThrough.test.ts` *(new)*, `packages/shared/src/index.ts`.
- `functions/src/lib/cameloClient.ts` (add non-retried `createCameloShift` / `updateCameloShift` helpers), `functions/src/callable/writeThrough.ts` *(new)*, `functions/src/callable/openShiftsNative.ts` *(new)*, `functions/src/callable/cleanerWeek.ts`, `functions/src/index.ts`.
- `functions/test/writeThrough.test.ts` *(new)*, `functions/test/openShiftsNative.test.ts` *(new)*.
- `firestore.rules`, `firestore.dev.rules`, `apps/customer/test/firestore-rules.test.ts`, `docs/firestore-schema.md`.

**PR 2 — Bilingual UI, E-Agreement Activation, `/today` Alert & Phase C Close:**
- `apps/ops/src/admin/lib/planner.ts`, `apps/ops/src/admin/pages/AdminPlannerPage.tsx`, `AdminPlannerPage.test.tsx`.
- `apps/ops/src/admin/components/agreements/AgreementDetailPanel.tsx`.
- `apps/ops/src/components/home/useTodayCrmData.ts`, `SalesAttentionGroup.tsx`.
- `apps/ops/src/staff/cleanerApi.ts`, `apps/ops/src/staff/MyWeekPage.tsx`, `MyWeekPage.test.tsx`, `apps/ops/src/staff/JobDetailPage.tsx`, `apps/ops/src/components/layout/StaffShell.tsx`.
- `apps/ops/src/i18n/locales/en.json`, `apps/ops/src/i18n/locales/fr.json`.
- `docs/ACTIVE_CYCLE.md`, `docs/projects/P3-E61.md`, `docs/plans/P3-E61_PLAN.md`, `docs/reports/P3-E61-close-YYYY-MM-DD.md`.

### Persona Impact
- **P12 Lauren & P16 Ryan:** Safe Owner-gated Camelo write-through, 1-click signed-agreement → series activation, `/today` failed-sync alerts, and hand-off resolution.
- **P9 Mike, P7 Carla, P13 Marcus, P11 Brenda:** Privacy-preserving Open Shifts (blocked windows hidden, caps protected) and self-service shift claiming / hand-offs in EN/FR.

### Risks & Mitigations
- **Accidental Camelo mutation from dev/preview:** `resolveEffectiveWriteThroughMode()` unconditionally forces `dry_run` when `databaseId === 'freshnest-dev'`.
- **Duplicate Camelo shifts on timeout:** `cameloGraphql` already uses `delays = []` for all mutations (zero automatic retries); failed pushes mark `cameloSync.status = 'failed'` for manual inspection/retry.
- **Double-claim race condition:** `claimNativeOpenShift` runs inside a Firestore transaction verifying `assignedUids.length === 0`.

### Schema Audit
- `scheduleSettings/writeThrough` (office read; server-only write): `{ mode: 'off' | 'dry_run' | 'live', updatedAt, updatedBy }`.
- `visits/{visitId}` optional fields added: `cameloSync?: { status, cameloShiftIds, lastAttemptAtMs, lastError }`, `handoffRequestedBy?: string | null`, `handoffReason?: string | null`, `sourceAgreementId?: string | null`.

---

## Strategy 2 — Single Monolithic PR

### Summary
Combine PR 1 (write-through/drift engine, 6 new callables, `firestore.rules`) and PR 2 (`/planner`, `AgreementDetailPanel`, `/today`, `/me/week`, `/me/jobs/:id` UIs) into one large PR.

### Files Changed
- Identical to Strategy 1 PR 1 + PR 2 combined.

### Persona Impact
- Same end state, but couples security rules + Camelo mutation callables with 5 UI surfaces in one large review.

### Risks & Mitigations
- Higher review & rollback complexity compared to Strategy 1.

### Schema Audit
- Identical to Strategy 1.

---

## Strategy 3 — Open Shifts & Agreement Activation First (Defer Camelo Write-Through to a Separate Epic)

### Summary
Ship Open Shifts/Hand-Offs and E-Agreement → Series Activation in `P3-E61` and defer Camelo Write-Through to `P3-E62`.

### Files Changed
- Subset of Strategy 1 without `writeThrough.ts` or Camelo shift mutations.

### Persona Impact
- Delays Lauren's ability to pilot live native scheduling with Camelo write-through before Wave C.

### Risks & Mitigations
- Splits Wave B2 into 3 epics unnecessarily when Strategy 1's 2-PR delivery already isolates the write-through backend cleanly in PR 1.

### Schema Audit
- Omits `scheduleSettings/writeThrough` and `visits.cameloSync`.

---

## Recommendation

**Proceed with Strategy 1 (Phased 2-PR Delivery).** It isolates the Owner-gated Camelo write-through bridge, drift engine, transactional Open Shifts/Hand-Off callables, and rules in PR 1 for thorough unit & emulator verification, then lands the bilingual `/planner`, Agreement activation, `/today` alert, and `/me/week` Open Shifts UI cleanly in PR 2 — completing all of **Wave B**.

---

*Phase A Gate: Halted for human approval. Reply to approve Strategy 1 (or choose Strategy 2 / 3) to begin Phase B execution of P3-E61 PR 1.*
