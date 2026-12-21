# P3-E54 Plan — Camelo Replacement Wave A Foundation (Nightly Mirror, `ScheduleSource` Adapter & Safe Write Path)

**Epic:** [`projects/P3-E54.md`](../projects/P3-E54.md) · **Status:** ✅ Approved & Executed (Strategy 1: PR 1 #121 & PR 2, 2026-12-21)  
**Created:** 2026-12-12 · **Operating Rule:** Camelo stays 100% live and untouched while we build and test.

---

## Strategy 1 — Phased 2-PR Rollout: PR 1 (Adapter + Mirror + Parity + 1h Capacity + ADR-025) & PR 2 (`applyScheduleChange` + Rules `F18`/`F15`) *(Recommended)*

### Summary
Deliver Wave A in **two clean, independently verifiable PRs** so zero-risk read-only mirror & adapter work ships immediately while security-rules changes (`F18`, `F15`, `W0-6`) get their own focused human-approved rules PR (per ADR-018 and `GEMINI.md`):

- **PR 1 (`functions-ops` + `packages/shared` + `apps/ops` + `scripts/ops-migration` + `docs/decisions/ADR-025`):**
  1. Introduce `ScheduleSource` interface + `CameloSource` (default, 100% identical behaviour) across all 10 Camelo touchpoints in `functions-ops`, gated by `scheduleSettings/source` (default `'camelo'`).
  2. Add `mirrorCameloNightly` (`02:00 America/Toronto`, read-only) writing gzipped JSON snapshots to private GCS (`gs://freshnest-aa51e-camelo-mirror/nightly/YYYY-MM-DD.json.gz`) and a summary doc to `scheduleMirrorRuns/{date}`.
  3. Add operator CLI `scripts/ops-migration/export-camelo-history.mjs` for full 3-yr ESA / 7-yr CRA historical Camelo export (with unit tests).
  4. Add pure `packages/shared/src/domain/parity.ts` (+ unit tests) comparing two `ScheduleSource` snapshots into `match` / `explained` / `unexplained` buckets.
  5. Add `60` min (`1h`) to `CAPACITY_DURATION_OPTIONS` in `packages/shared/src/domain/capacity.ts`, sync to `functions-ops/src/shared/capacity.ts`, and expose the `1h` pill in `CapacityView.tsx`.
  6. Draft `docs/decisions/ADR-025-native-schedule-architecture-and-camelo-cutover.md` (Proposed → Accepted on PR approval).
- **PR 2 (`functions/` + `firestore.rules` + `firestore.dev.rules` + rules tests):**
  1. Add `applyScheduleChange` callable in `functions/` (Owner/Manager gated, transactional `expectedRev` concurrency check, `rev` increment, mandatory `auditLog` before/after entry).
  2. Close `F18` (make `lastChange` required in `firestore.rules`) and `F15` (re-sync `firestore.dev.rules`).
  3. Add server-only (`allow read, write: if false`) rules for `scheduleMirrorRuns/{date}` and `scheduleParity/{date}`.

### Files Changed

**PR 1 — Adapter, Mirror, Parity, 1h Capacity & ADR-025:**
- `functions-ops/src/source.ts` *(new)* — `ScheduleSource` interface covering shifts, timesheets, review, live, timesheet actions, my-week, people lookup (`findPersonEmail` / directory), visit ownership (`visitOwnership`), and `autoApproveTimesheets` + `CameloSource` implementation.
- `functions-ops/src/api.ts`, `functions-ops/src/core.ts`, `functions-ops/src/index.ts`, `functions-ops/src/stores.ts`, `functions-ops/src/firestore.ts` — wire `source: ScheduleSource`, `scheduleSettings/source` reader (default `'camelo'`), `FirestoreMirrorRuns`, and scheduled `mirrorCameloNightly` (`02:00 America/Toronto`).
- `functions-ops/src/routes/{shifts,timesheets,timesheet-review,live,timesheet-actions,my-week,visit-photos,attendance,auto-approve-job}.ts` & `functions-ops/src/who.ts` — delegate Camelo calls through `deps.source` (zero behaviour change on `CameloSource`).
- `functions-ops/src/routes/mirror-job.ts` *(new)* — read-only nightly snapshot of prior 14d + next 28d shifts, timesheets, clients/sites, and active users → GCS `.json.gz` + `scheduleMirrorRuns/{date}`.
- `functions-ops/src/core.test.ts` — unit tests for `ScheduleSource` routing, `scheduleSettings/source` fallback, and `mirrorCameloNightly`.
- `packages/shared/src/domain/parity.ts` & `parity.test.ts` *(new)* — pure parity comparison engine (employee-day hours, client-day billed minutes, visit count, crew set, 15-min rounding, ghost-duplicate explanation).
- `packages/shared/src/domain/capacity.ts`, `capacity.test.ts`, `functions-ops/src/shared/capacity.ts`, `apps/ops/src/components/capacity/CapacityView.tsx`, `CapacityView.test.tsx` — add `60` min (`1h`) duration option and bilingual label.
- `scripts/ops-migration/export-camelo-history.mjs` & `scripts/ops-migration/ops-migration.test.mjs` — operator historical export CLI + tests.
- `docs/decisions/ADR-025-native-schedule-architecture-and-camelo-cutover.md` *(new)*.

**PR 2 — Safe Write Path (`W0-6`) & Security Rules (`F18`, `F15`):**
- `functions/src/callable/schedule.ts` *(new)* & `functions/src/index.ts` — `applyScheduleChange` Owner/Manager callable with transactional `expectedRev` check, `rev` increment, and `auditLog` entry.
- `functions/src/callable/schedule.test.ts` *(new)* — unit tests for auth gating, stale `expectedRev` (`failed-precondition`), `rev` increment, and audit logging.
- `firestore.rules` & `firestore.dev.rules` — enforce required `lastChange` (`F18`), sync dev rules (`F15`), add server-only rules for `scheduleMirrorRuns` and `scheduleParity`.
- `apps/customer/src/test/firestore.rules.test.ts` (or existing rules test suite) — verify `F18`, `F15`, and server-only denials.

### Persona Impact
- **P12 Lauren Arsenault & P16 Ryan:** Zero change to live Camelo workflows; immediately gains `1h` capacity slot checking and begins accumulating verifiable nightly parity & ESA/CRA historical archives.
- **P7–P15 Staff:** Zero change to their live Camelo app; `applyScheduleChange` establishes the safe transactional backbone for Wave B.
- **P3 Margaret:** `1h` pill in `CapacityView` maintains `48px` touch target and `16px` body floor.

### Risks & Mitigations
- **Refactor regression across 10 `functions-ops` Camelo touchpoints:** Mitigated by keeping `CameloSource` 1:1 with existing GraphQL queries/mutations and running the full `test:ops:functions` (3,800+ lines of `core.test.ts`), `test:ops`, and Playwright `test:ops:e2e` suites.
- **Camelo rate limits during nightly mirror:** Mirror runs at `02:00 America/Toronto` (off-hours), uses existing `cameloRetry` (`Retry-After` backoff), and shards shifts by day just like `routes/shifts.ts`.
- **GCS bucket creation:** Operator creates private bucket `freshnest-aa51e-camelo-mirror` (`us-central1`, uniform access, public-access-prevention) before enabling `mirrorCameloNightly` in prod; function degrades gracefully with a clear log if unconfigured.
- **`F18` rules tightening breaking an older client tab:** `P3-E37` PR 1 shipped `2026-10-28` (~6 weeks ago), so all active clients already write `lastChange`; emulator rules tests verify every write path.

### Schema Audit
- **New server-only Ops collections (§17, `allow read, write: if false`):**
  - `scheduleMirrorRuns/{YYYY-MM-DD}` — `{ date, startedAt, completedAt, ok, gcsPath, counts: { shifts, timesheets, users, clients }, error }`
  - `scheduleParity/{YYYY-MM-DD}` — `{ date, generatedAt, periodStart, matchCount, explainedCount, unexplainedCount, items }`
- **New `scheduleSettings` doc (§17.11, server-only):**
  - `scheduleSettings/source` — `{ defaultSource: 'camelo' | 'native', overrides: Record<string, 'camelo' | 'native'>, updatedAt, updatedBy }`
- **Zero changes** to existing `bookings`, `jobs`, `staff`, `scheduleInvoiced`, `scheduleClientRates`, or `scheduleAttendance` schemas.

---

## Strategy 2 — Single Monolithic PR (Adapter + Mirror + `applyScheduleChange` + Rules Together)

### Summary
Combine all of Strategy 1 (PR 1 + PR 2) into one PR touching `functions-ops`, `functions`, `apps/ops`, `packages/shared`, `scripts/ops-migration`, and `firestore.rules`.

### Files Changed
- Identical file list to Strategy 1, delivered in a single PR.

### Persona Impact
- Same end state as Strategy 1, but delays the nightly mirror start until security rules (`F18`/`F15`) and `applyScheduleChange` are reviewed and approved together.

### Risks & Mitigations
- **Large blast radius & slower review:** Mixing `firestore.rules` (which auto-deploys on merge per ADR-018) with a 10-route `functions-ops` refactor increases rollback risk and makes PR review harder.

### Schema Audit
- Identical to Strategy 1.

---

## Strategy 3 — Mirror-Only First (Defer `ScheduleSource` Adapter & `applyScheduleChange` to Wave B)

### Summary
Ship only `mirrorCameloNightly`, `export-camelo-history.mjs`, `1h` capacity, and `ADR-025` now; defer `ScheduleSource` abstraction and `W0-6` (`applyScheduleChange`) until Wave B1/B2 epics begin.

### Files Changed
- `functions-ops/src/routes/mirror-job.ts`, `functions-ops/src/index.ts`, `scripts/ops-migration/export-camelo-history.mjs`, `packages/shared/src/domain/capacity.ts`, `apps/ops/src/components/capacity/CapacityView.tsx`, `docs/decisions/ADR-025-...md`.

### Persona Impact
- **P12 & P16:** Starts mirror history fastest, but leaves `F18` and `W0-6` open longer and forces Wave B1/B2 PRs to simultaneously refactor `functions-ops` routes while building new features.

### Risks & Mitigations
- **Higher Wave B churn:** Without `ScheduleSource` and `applyScheduleChange` in place first, Wave B1 (cleaner PWA + `timeEvents`) and Wave B2 (native scheduler) will collide on route refactors and risk bypassing server-checked writes.

### Schema Audit
- Adds only `scheduleMirrorRuns/{YYYY-MM-DD}` now; defers `scheduleSettings/source`, `scheduleParity`, and `F18`/`F15` rules changes.

---

## Recommendation

**Strategy 1** is recommended: it keeps `firestore.rules` cleanly isolated in PR 2 for focused human sign-off (ADR-018), starts the read-only nightly Camelo mirror and `ScheduleSource` adapter in PR 1 with zero risk to live Camelo operations, and puts `applyScheduleChange` (`W0-6`) in place before any Wave B1/B2 schema work begins.

**HALT — Awaiting human approval of Strategy 1 (or 2 / 3) before writing any code.**
