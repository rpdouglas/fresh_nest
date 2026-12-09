# P3-E48 Plan — Automated Timesheet Approval (Hybrid 1-Click + Hourly Background Job)

**Epic:** [`projects/P3-E48.md`](../projects/P3-E48.md) · **Status:** ✅ Approved & Executed (Strategy 1, 2026-12-09)

---

## Strategy 1 — Single-PR Hybrid in `packages/shared` + `functions-ops` (`scheduleApi` + Hourly `onSchedule`) + `apps/ops` *(Recommended)*

### Summary
Build a single-source-of-truth pure evaluation engine in `packages/shared/src/domain/autoApprove.ts` (synced into `functions-ops/src/shared/autoApprove.ts` with a unit parity test, matching `functions/scripts/sync-shared.cjs`), extend the existing server-only `scheduleSettings` store and `POST /api/settings` endpoint with Owner-only auto-approve controls (`Off` / `Dry-run` / `Live`, thresholds, and `liveEnabledAt` cutoff), add an hourly scheduled Cloud Function `autoApproveTimesheets` (`0 8-21 * * *` `America/Toronto`) inside `functions-ops/`, and upgrade `ReviewView` and `/today` (`DashboardView`) with clean/held badges, hold-reason pills, 1-click **"Approve X clean"**, the Owner control panel, and auto-approval visibility.

- **Zero Firestore security rules changes:** Reuses existing server-only collections `scheduleSettings` (`autoApprove` & `autoApproveLastRun` docs) and `scheduleChangeLog` (`action: 'auto-approve'`, `email: 'auto-approve@system'`, 3-year Ontario ESA TTL).
- **Zero `firebase.json` hosting rewrite changes:** Extends `POST /api/settings` (`get` returns `{ grace, autoApprove, autoApproveLastRun }`; `setAutoApprove` is Owner-only; `runAutoApprove` lets the Owner trigger an on-demand dry-run preview) and uses existing `POST /api/timesheet-actions` (`approve`, `log`, `comments`).
- **Accurate human-comment filtering:** Only inspects Camelo comments for candidate sheets with `comments > 0` that pass all other rules, checking `!systemGenerated` so Camelo's automatic system log comments never trigger false holds.
- **Safe Dry-run storage:** Stores the latest run summary and dry-run candidate snapshot in `scheduleSettings/autoApproveLastRun` (overwritten each run) so hourly dry-runs never flood `scheduleChangeLog` with duplicate entries; `scheduleChangeLog` records only real Camelo mutations (`action: 'auto-approve'`).

### Files Changed

**Shared Pure Domain Engine (`packages/shared/` & `functions-ops/src/shared/`):**
- `packages/shared/src/domain/autoApprove.ts` *(new)* — Pure, zero-dep rule engine:
  - Types: `AutoApproveMode` (`'off' | 'dry_run' | 'live'`), `AutoApproveSettings`, `AutoApproveLastRun`, `HoldReasonCode`, `HoldReason`, `AutoApproveRowResult`, `AutoApproveEvaluation`.
  - Defaults & Zod-compatible bounds: `scheduleToleranceMinutes` (default `15`, bounds `5–60`), `teamSpreadMinutes` (default `5`, bounds `1–30`), `coolOffMinutes` (default `60`, bounds `0–240`).
  - `evaluateAutoApprove(input)`:
    - Evaluates all baseline hard stops (unmatched, open `to == null`, `REJECTED`/`PROCESSED`, `LeaveRequest`, On Call, cleaner overlaps, `>12h`, split/duplicate sheets per shift).
    - Evaluates policy blockers (`TimeCard` required, direct `shiftId` link required, incomplete checklists `<100%`, `referenceObject.note` or human `!systemGenerated` comments, plus `"notes_loading"` conservative hold while UI comments fetch).
    - Evaluates `±scheduleToleranceMinutes` on **start**, **end**, AND **duration** (`scheduledMinutes = (end - start) - breakDuration`).
    - Evaluates multi-cleaner partner visits (`shiftPartners`): verifies every scheduled partner has a completed timesheet (including already-approved partners), checks `max - min <= teamSpreadMinutes` on matching scheduled `startTime` boundaries and matching scheduled `endTime` boundaries (supporting staggered shifts cleanly), and enforces **whole-visit hold** if any unapproved partner on the visit is flagged.
    - Optionally enforces background-only constraints (`enforceCoolOff`: `now >= max(shiftEnd, sheetTo) + coolOffMinutes`, `minCompletedAfterMs`: `liveEnabledAt` cutoff, and `periodStart` floor).
- `packages/shared/src/domain/autoApprove.test.ts` *(new)* — Exhaustive unit test suite covering every solo, multi-cleaner, staggered, already-approved partner, comment/checklist/TimeCard/overlap/cool-off/cutoff edge case.
- `packages/shared/src/index.ts` — Re-export `autoApprove` types and helpers.
- `functions-ops/src/shared/autoApprove.ts` *(new, synced from `packages/shared/src/domain/autoApprove.ts`)* + parity assertion in `functions-ops/src/core.test.ts` ensuring the synced file matches `packages/shared` byte-for-byte.

**Backend (`functions-ops/`):**
- `functions-ops/src/who.ts` — Extend `requireOffice` to return `{ email, officeRole: 'owner' | 'manager' }` (reading the role already returned by `deps.resolveOfficeAllowlist`; defaults to `'owner'` only for legacy `deps.editors` test mode) and add `requireOwner(req, deps)` returning `403` for Managers.
- `functions-ops/src/stores.ts` & `functions-ops/src/firestore.ts` — Extend `SettingsStore` / `MemorySettingsStore` / `FirestoreSettings` with `getAutoApprove()`, `setAutoApprove(patch, by, now)`, `getAutoApproveLastRun()`, and `setAutoApproveLastRun(run)` backed by `scheduleSettings/autoApprove` and `scheduleSettings/autoApproveLastRun`. When transitioning `mode` into `'live'` (from `'off'` or `'dry_run'`), stamp `liveEnabledAt = now` (preserving existing `liveEnabledAt` if already `'live'` and only thresholds are edited).
- `functions-ops/src/routes/timesheet-review.ts` — Export reusable `fetchReviewPeriod(start, deps)` so both `POST /api/timesheet-review` and the scheduled auto-approve runner share the exact same Camelo fetch + `dedupeTimesheets` + `withPartners` pipeline.
- `functions-ops/src/routes/auto-approve-job.ts` *(new)* — Pure, testable runner `runAutoApproveSweep(deps, opts?)`:
  - Reads `scheduleSettings/autoApprove`; exits early with zero Camelo reads when `mode === 'off'` (unless explicit Owner on-demand dry-run).
  - Determines current Toronto pay period (`fridayOf(todayToronto)`), loads `fetchReviewPeriod`.
  - Runs first-pass `evaluateAutoApprove` to find candidate sheets with `comments > 0`; fetches Camelo comments (`!systemGenerated`) ONLY for those candidates; re-evaluates final eligibility with `enforceCoolOff: true` and (in `'live'` mode) `minCompletedAfterMs: settings.liveEnabledAt`.
  - In `'dry_run'`: writes summary + candidate preview list to `scheduleSettings/autoApproveLastRun` (zero Camelo mutations).
  - In `'live'`: calls Camelo `approveTimesheets` in batches of `<=100`, logs each result to `deps.changeLog` (`email: "auto-approve@system"`, `action: "auto-approve"`), clears `readCache`, and saves `scheduleSettings/autoApproveLastRun`.
- `functions-ops/src/routes/settings.ts` — Extend `POST /api/settings`:
  - `action: "get"` (any office user) returns `{ settings: { grace, autoApprove, autoApproveLastRun }, officeRole }`.
  - `action: "setAutoApprove"` (Owner-only via `requireOwner`, Zod-validated) updates `mode`, `scheduleToleranceMinutes`, `teamSpreadMinutes`, `coolOffMinutes`.
  - `action: "runAutoApproveDryRun"` (Owner-only) runs `runAutoApproveSweep(deps, { forceDryRun: true })` so Lauren can test the exact server evaluation immediately before enabling the schedule.
- `functions-ops/src/index.ts` — Export `autoApproveTimesheets = onSchedule({ schedule: "0 8-21 * * *", timeZone: "America/Toronto", region: "us-central1", secrets: [CAMELO_TOKEN], timeoutSeconds: 120, memory: "256MiB" }, ...)` alongside `scheduleApi`.
- `functions-ops/src/core.test.ts` & `functions-ops/src/emulator/firestore.test.ts` — Tests for Owner vs Manager (`403`) vs Cleaner (`403`) authorization, `liveEnabledAt` stamping, `runAutoApproveSweep` (Off / Dry-run / Live / `!systemGenerated` comment check / batching / failure handling / non-retroactive cutoff), and Firestore emulator persistence for `scheduleSettings/autoApprove` + `autoApproveLastRun`.

**Frontend (`apps/ops/`):**
- `apps/ops/src/types.ts` — Export/re-use `AutoApproveSettings`, `AutoApproveLastRun` types on `Settings`.
- `apps/ops/src/api.ts` & `apps/ops/src/lib/queries.ts` — Extend `getSettings()` to return `{ grace, autoApprove, autoApproveLastRun }`, add `saveAutoApproveSettings(...)` and `runAutoApproveDryRun(...)`, and add `changeLogQuery(periodStart, token)` for the collapsible auto-approved panel.
- `apps/ops/src/components/AutoApprovePanel.tsx` *(new)* — Compact collapsible Owner control panel + status bar for `ReviewView`:
  - Shows current mode badge (`Off` / `Dry-run` / `Live`), active rules (`±15m` schedule · `±5m` team · `60m` cool-off), last hourly run summary, and a "Run dry-run preview" button (Owner-only).
  - Owners can change mode (`Off` / `Dry-run` / `Live` with confirmation note when activating `Live`) and edit thresholds (`min-h-[48px]` inputs/buttons, WCAG AA). Managers see read-only status with clear "Managed by Owner" note.
- `apps/ops/src/components/ReviewView.tsx` — Upgrade Unapproved Timesheets:
  - Evaluates `evaluateAutoApprove` reactively against loaded `data`, `notes` (with `notesLoading` guard while comments fetch), and `autoApproveSettings`.
  - Adds KPI tile for **Clean (ready to approve)** and a 1-click **"Approve X clean"** button (opening `Confirm` preview with only the clean entries; disabled while notes are still loading).
  - Displays **Clean** pill or specific **Hold reason** pills on every row (e.g. `Start +22m`, `Team clock-out spread 7m`, `Waiting for partner`, `Incomplete checklist`, `Has cleaner note`, `Entered by hand`, `Unlinked shift`).
  - Adds collapsible **"Auto-approved this period (N)"** panel (filtering `scheduleChangeLog` where `action === 'auto-approve'` and `ok === true`) plus Dry-run preview list when in `Dry-run` mode.
- `apps/ops/src/components/DashboardView.tsx` & `apps/ops/src/i18n/locales/{en,fr}.json` — Add a concise, bilingual EN/FR activity note inside the `/today` Paperwork / Needs attention section summarizing recent auto-approve activity (e.g., `"Auto-approved 6 visits · 2 waiting"` or `"Auto-approve dry-run active · 4 clean ready"`), clicking through to `/pay?view=review`.
- `apps/ops/src/App.tsx` — Pass `isOwner`, `autoApproveSettings`, and `autoApproveLastRun` (from existing `settingsQuery`) to `ReviewView` and `DashboardView`.
- `apps/ops/src/components/ReviewView.test.tsx` *(new)* & `apps/ops/e2e/tests/auto-approve.spec.ts` *(new)* — Component tests for Owner vs Manager panel, hold-reason pills, 1-click clean approval, and Playwright E2E test against the local pretend-Camelo harness (`apps/ops/e2e/server.ts`).

**Docs (Phase C close):**
- `docs/firestore-schema.md` (§17.11 `scheduleSettings/autoApprove` and `scheduleSettings/autoApproveLastRun`; §17.1 note on `action: 'auto-approve'` / `email: 'auto-approve@system'`), `docs/ACTIVE_CYCLE.md`, `docs/HANDOFF.md` (if Cloud Scheduler / deploy verification note needed), `docs/reports/P3-E48-close-YYYY-MM-DD.md`, `GEMINI.md` (note `autoApproveTimesheets` scheduled function in `functions-ops`), and `user-guide/` update.

### Persona Impact
- **P12 Lauren Arsenault:** Immediate 1-click relief + safe `Off → Dry-run → Live` path to hands-off hourly automation; full compliance auditability in `scheduleChangeLog`; Owner-only policy lock.
- **P16 Ryan:** 1-click "Approve X clean" and hold-reason visibility with enforced read-only settings (`403` server guard).
- **P3 / P11 / P14:** `≥16px` text, `≥48px` interactive targets, bilingual EN/FR on `/today` (`i18n.test.ts` clean).

### Risks & Mitigations
- **Irreversible Camelo approval:** Mitigated by 4-layer safety: (1) default `mode: 'off'`, (2) `Dry-run` preview mode, (3) non-retroactive `liveEnabledAt` cutoff + 60m cool-off + whole-visit atomicity + checklist/note/TimeCard/link hard stops, (4) full audit logging in `scheduleChangeLog`.
- **Cloud Scheduler IAM on first `onSchedule` deploy in `functions-ops`:** `functions/` (`codebase: "default"`) already runs Cloud Scheduler functions (`onDailyFirestoreExport`, `reminders`, `reviews`) in `freshnest-aa51e`, so the Cloud Scheduler API and project service agents are already enabled; `deploy-ops.yml` runs `firebase deploy --only functions:ops`, which deploys both `scheduleApi` and `autoApproveTimesheets` automatically.
- **Camelo rate limits on hourly runs:** Skips Camelo completely when `mode === 'off'`; only fetches `!systemGenerated` comments for unapproved candidates that have `comments > 0` AND passed all other checks; runs at most 14 times/day (`0 8-21 * * *`).
- **Stale UI state on 1-click approval:** `ReviewView` holds rows with `comments > 0` until the comments request resolves, and existing `timesheet-actions.ts` re-reads each sheet from Camelo before approving (skipping already-approved/processed entries safely).
- **Shared-file drift between `packages/shared` and `functions-ops`:** Automated parity test in `functions-ops/src/core.test.ts` fails immediately if the two files diverge.

### Schema Audit
- **Zero new collections, zero `firestore.rules` / `firestore.dev.rules` changes, zero composite indexes needed.**
- Extends existing §17.11 `scheduleSettings/{settingId}` (already server-only `allow read, write: if false`) with two new documents:
  - `scheduleSettings/autoApprove`: `{ mode: 'off' | 'dry_run' | 'live', scheduleToleranceMinutes: number, teamSpreadMinutes: number, coolOffMinutes: number, liveEnabledAt: number | null, updatedAt: number | null, updatedBy: string | null }`
  - `scheduleSettings/autoApproveLastRun`: `{ at: number, mode: 'dry_run' | 'live', periodStart: string, scannedCount: number, eligibleCount: number, approvedCount: number, heldCount: number, failedCount: number, error: string | null, items: Array<{ timesheetId: string, employee: string | null, clientName: string, sheetFrom: string, minutes: number, status: 'approved' | 'would_approve' | 'failed', message?: string | null }> }`
- Reuses existing §17.1 `scheduleChangeLog/{autoId}` with `action: 'auto-approve'` and `email: 'auto-approve@system'` (exact existing schema + 3-year `expireAt` TTL).

---

## Strategy 2 — Two-PR Staged Rollout (PR 1: Engine + 1-Click UI + Owner Controls; PR 2: Hourly `onSchedule` Function)

### Summary
Split Strategy 1 cleanly into two sequential PRs:
- **PR 1:** Pure rule engine (`packages/shared` + `functions-ops/src/shared`), Owner-only `scheduleSettings/autoApprove` API + `requireOwner`, `ReviewView` clean/held pills + 1-click **"Approve X clean"** + Owner control panel (with on-demand dry-run preview) + `/today` activity summary.
- **PR 2:** Add `autoApproveTimesheets` `onSchedule` export in `functions-ops/src/index.ts`, deploy Cloud Scheduler job, and activate `Dry-run` / `Live` hourly automation after Lauren tests 1-click approval on a live pay week.

### Files Changed
Same total file footprint as Strategy 1, split cleanly so PR 1 touches zero Cloud Scheduler infrastructure and PR 2 adds only the `onSchedule` export + `index.ts` wiring (~40 lines) + schedule tests.

### Persona Impact
- **P12 & P16:** Gets 1-click clean approval and hold-reason clarity into production faster with zero scheduler deploy risk in PR 1; hourly background automation arrives once PR 2 merges.

### Risks & Mitigations
- **Lowest per-PR deploy risk:** Isolates the new Cloud Scheduler function deploy in PR 2 after the rule engine has already been battle-tested via 1-click approval in production.
- **Tradeoff:** Two PR/deploy cycles, and the Owner mode toggle (`Dry-run` / `Live` scheduled runs) won't run automatically until PR 2 merges (PR 1 would label the hourly schedule as pending PR 2 or hide the `Live` schedule option until PR 2).

### Schema Audit
Identical to Strategy 1 (`scheduleSettings/autoApprove`, `scheduleSettings/autoApproveLastRun`, existing `scheduleChangeLog`; zero rules changes).

---

## Strategy 3 — Keep `functions-ops` HTTP-Only and Place Hourly `onSchedule` in `functions/` (`codebase: "default"`)

### Summary
Keep `functions-ops` strictly as the single HTTP `scheduleApi` function and place the hourly `autoApproveTimesheets` Cloud Scheduler function inside `functions/src/scheduled/` (where `onDailyFirestoreExport`, `reminders`, and `reviews` already live), while still building the UI and settings endpoints in `apps/ops` and `functions-ops`.

### Files Changed
- All `packages/shared`, `apps/ops`, and `functions-ops` API/UI files from Strategy 1, **plus:**
- `functions/src/scheduled/autoApproveTimesheets.ts` *(new)* — Duplicates Camelo GraphQL `ReviewTimesheets`/`ReviewShifts`/`approveTimesheets`/comments queries, `dedupeTimesheets`, `withPartners`, and `scheduleChangeLog` / `scheduleSettings` Firestore writes using `firebase-admin` v13.
- `functions/src/index.ts` — Export `autoApproveTimesheets`.
- `functions/src/shared/autoApprove.ts` — Auto-synced via `functions/scripts/sync-shared.cjs`.

### Persona Impact
- Same end-user experience for P12 Lauren and P16 Ryan, but introduces two separate Camelo payroll clients (`functions/` and `functions-ops/`) that can drift subtly on pagination, deduplication, or partner-matching logic.

### Risks & Mitigations
- **Violates ADR-022 isolation:** `functions/` currently only touches Camelo for Won Lead client/site push (`P3-E42`); duplicating payroll timesheet queries, `withPartners`, and `scheduleChangeLog` writes into `functions/` creates cross-codebase drift and double cleanup work when Camelo is retired in Phase 3 Wave C.
- **Deploy split:** Changing a timesheet review or partner rule would require deploying *both* `firebase-deploy.yml` (`functions:default`) and `deploy-ops.yml` (`functions:ops`).

### Schema Audit
Identical Firestore documents to Strategy 1, but written from two separate Cloud Functions codebases (`default` and `ops`) with different `firebase-admin` major versions (v13 vs v14).

---

## Recommendation

**Strategy 1** is recommended:
1. Keeps all Camelo timesheet, partner-matching, `scheduleSettings`, and `scheduleChangeLog` logic inside **one** codebase (`functions-ops`), honoring ADR-022 so Wave C Camelo retirement stays a clean single-folder teardown.
2. Ships **zero Firestore security rules changes** and **zero `firebase.json` hosting rewrite changes**.
3. Safely defaults to **`mode: 'off'`** with Owner-only **`Dry-run`** preview and a non-retroactive **`liveEnabledAt`** cutoff — giving Lauren the exact safety of a staged rollout directly inside the app without needing a second PR/deploy cycle.
4. Establishes a single pure rule engine in `packages/shared/src/domain/autoApprove.ts` ready for reuse when native FSM `timeEvents` replace Camelo in Phase 3.

---

> **Phase A Gate:** Halting here for human review and approval. Please reply to approve **Strategy 1** (or pick **Strategy 2** / **Strategy 3**, or request changes) before any code is written.
