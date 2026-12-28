# P3-E62 Plan — Automatic Late-Clean Shift Cascading & Delay Notifications

**Epic:** [`projects/P3-E62.md`](../projects/P3-E62.md) · **Status:** ✅ Completed (2026-12-28 — Strategy 1)  
**Created:** 2026-12-28 · **Personas:** P12 Lauren, P16 Ryan, P1 Diane, P5 Sophie, P6 Gallagher, P8 Jasmine, P9 Mike, P10 Ahmed, P11 Brenda, P14 Sylvie, P15 Daniel, P3 Margaret  
**Operating Rule:** Native `visits` only (via existing Camelo write-through when enabled); `settings/policy.autoShiftMode` defaults to **`off`** (`off` → `propose_only` → `hybrid_auto`); unconfirmed overruns never silently auto-shift; hard constraints always halt & escalate; never auto-pull earlier once a client is notified.

---

## Strategy 1 — Phased 2-PR Delivery: PR 1 (Pure `shiftCascade.ts` Engine, `validateAssignment()` Client Deadlines, Callables, Reactive `recordTimeEvent` Hook, Scheduled Overrun/SMS Sweep, Rules & Schema) & PR 2 (Bilingual Cleaner ETA Prompt, `/today` & `/planner` Undo/Approve/Preview UX, Settings Toggle & Phase C Close) *(Recommended)*

### Summary
Follow our proven 2-PR cadence (`P3-E54`–`P3-E61`), isolating all transactional cascade math, scheduled functions, and security rules in PR 1 (shipping safely behind `autoShiftMode: 'off'`) before landing the bilingual cleaner and office UIs in PR 2:

- **PR 1 — Pure Domain, Server Callables, Scheduled Sweep, Rules & Schema:**
  1. **Shared Pure Domain (`packages/shared/src/domain/`):**
     - `policy.ts`: Add `autoShiftMode: 'off' | 'propose_only' | 'hybrid_auto'` (default `'off'`), `autoShiftMaxMinutes` (`30`), `autoShiftClientNotifyMinMinutes` (`15`), `autoShiftUndoWindowMinutes` (`3`, bounded `3–5`), `autoShiftRoundingMinutes` (`5`) to `PolicySettings` & validation schema.
     - `scheduler.ts`: Extend `NativeVisit` / `NativeSeries` types with optional `noAutoShift?: boolean`, `latestEndTime?: string | null` (`HH:mm` Toronto), and visit-only audit fields `originalStartTime`, `originalEndTime`, `cumulativeShiftMinutes`, `clientDelayNotifiedAt`. Add non-overridable `NO_AUTO_SHIFT` and `CLIENT_LATEST_END` hard-block checks to `validateAssignment()` (when evaluating auto-shifts).
     - `shiftCascade.ts` *(new)* + `shiftCascade.test.ts` *(new)*: Pure `planShiftCascade()` engine implementing:
       - Slack absorption first + full preservation of drive / transit (P8) / 30-min Akwesasne-Snye bridge (P15) buffers (never compressed).
       - 5-minute ceiling rounding preserving `durationMinutes`.
       - Cumulative delay calculation from `originalStartTime` against `autoShiftMaxMinutes` (`30 min`).
       - Multi-cleaner team check: evaluate `validateAssignment()` for **every** cleaner in `assignedUids` (and any secondary teammate cascade); halt & escalate on any hard block (never leaking P9 Mike's private `blockedWindow` label).
       - No-whipsaw guard: never shift earlier than current `startTime` when `clientDelayNotifiedAt` is set.
       - Returns deterministic `{ outcome: 'no_change' | 'auto_apply' | 'proposed' | 'escalated', affectedVisits[], blockedVisits[] }`.
  2. **Cloud Functions (`functions/`):**
     - `functions/src/callable/settings.ts`: Support the 5 new `autoShift*` fields in Owner-only `updatePolicySettings` (with versioned `settings/policy/history/{version}` + `auditLog`).
     - `functions/src/callable/planner.ts`: Persist `noAutoShift` and `latestEndTime` in `saveNativeVisit` / `createRecurringSeries` / `updateRecurringSeries` (and propagate series defaults to materialized visits).
     - `functions/src/callable/shiftCascade.ts` *(new)* + `functions/test/shiftCascade.test.ts` *(new)*:
       - `reportVisitRunningLate` (authenticated assigned cleaner): accepts `{ visitId, extraMinutes: 15 | 30 | 45 }`, runs `planShiftCascade()`, applies transactionally in `hybrid_auto` (recording `shiftCascades/{id}` with `status: 'pending_undo'`, `undoExpiresAt`), triggers Camelo write-through if enabled, notifies affected cleaners in EN/FR via `notify()`, or records `'proposed'` / `'escalated'` for Lauren/Ryan.
       - `approveShiftCascade`, `undoShiftCascade`, `dismissShiftCascade` (Owner/Manager): transactional apply/revert with `rev` check, Camelo write-through sync, cleaner notifications, and `auditLog`.
     - `functions/src/callable/timeClock.ts`: Reactive late `depart` hook calling shared cascade helper when `depart` is past scheduled `endTime` and `autoShiftMode !== 'off'` (respecting no-whipsaw).
     - `functions/src/scheduled/shiftOverruns.ts` *(new)* + `functions/test/shiftOverruns.test.ts` *(new)*: Every 5 min during `08:00–20:00 America/Toronto`:
       1. Dispatches deferred EN/FR client delay notifications via `notify()` for `shiftCascades` in `pending_undo` whose `undoExpiresAt <= now` (only visits shifted `>= autoShiftClientNotifyMinMinutes`, respecting `smsConsent` & quiet hours), stamps `clientDelayNotifiedAt` on each visit, and marks cascade `applied`.
       2. Detects active visits clocked in past `endTime + 10 min` with no `depart` and no recent `reportVisitRunningLate` tap → prompts cleaner and creates an `unconfirmed_overrun` alert for Lauren/Ryan (**never silently auto-shifts**).
  3. **Security Rules & Schema (`firestore.rules`, `firestore.dev.rules`, `apps/customer/test/firestore-rules.test.ts`, `docs/firestore-schema.md`):**
     - Add `shiftCascades/{cascadeId}`: `allow read: if isOffice(); allow write: if false;` — keeping `firestore.dev.rules` byte-for-byte identical (`F15`) with emulator rules tests.
     - Document new `settings/policy`, `visits`, `series`, and `shiftCascades` fields in `docs/firestore-schema.md`.

- **PR 2 — Bilingual Cleaner & Office UI, Settings & Phase C Close:**
  1. **Cleaner Workspace (`/me/jobs/:id` & `/me/week`):**
     - `apps/ops/src/staff/JobDetailPage.tsx` & `cleanerApi.ts`: High-contrast EN/FR **"Still on site? / Toujours sur place ?"** card near/past `endTime` with 48 px icon-first buttons (`+15m`, `+30m`, `+45m`, `Done`) calling `reportVisitRunningLate`; `old → new` time pill on shifted visits.
     - `apps/ops/src/staff/MyWeekPage.tsx`: Show subtle `old → new` time badge on shifted native visits.
  2. **Office `/today` Command Center:**
     - `apps/ops/src/components/home/useTodayCrmData.ts` & `SalesAttentionGroup.tsx`: Subscribe to today's active `shiftCascades` (`pending_undo`, `proposed`, `escalated`, `unconfirmed_overrun`) and render a live action banner with active 3–5 min Undo countdown + 1-tap **Undo**, **Approve**, or **Review in Planner** buttons.
  3. **Office `/planner` (`AdminPlannerPage.tsx`):**
     - Add `noAutoShift` ("Lock time — do not auto-shift") checkbox and optional `latestEndTime` ("Must finish by") input to Visit & Series Composer.
     - Render visual before/after ghost preview cards on the week grid for pending/escalated cascades with 1-tap **Approve**, **Undo**, or **Reassign** controls.
  4. **Office Settings (`AdminSettingsPage.tsx`):**
     - Add Owner-only **Late-Clean Auto-Shift** section with 3-mode selector (`Off` / `Propose only` / `Hybrid auto`) and threshold fields (Managers read-only).
  5. **Bilingual EN/FR Copy & Verification:**
     - Symmetric keys in `apps/ops/src/i18n/locales/en.json` and `fr.json` (`i18n.test.ts` + `Linguistic_Auditor`), `Brand_Auditor`, `Data_Steward`, `Security_Auditor`, full build/lint/test suite, and Phase C close report.

### Files Changed

**PR 1 — Pure Domain, Callables, Scheduled Sweep, Rules & Schema:**
- `packages/shared/src/domain/policy.ts`, `scheduler.ts`, `scheduler.test.ts`, `shiftCascade.ts` *(new)*, `shiftCascade.test.ts` *(new)*, `packages/shared/src/index.ts`.
- `functions/src/callable/settings.ts`, `planner.ts`, `timeClock.ts`, `shiftCascade.ts` *(new)*, `functions/src/scheduled/shiftOverruns.ts` *(new)*, `functions/src/index.ts`.
- `functions/test/shiftCascade.test.ts` *(new)*, `functions/test/shiftOverruns.test.ts` *(new)*, `functions/test/timeClock.test.ts`.
- `firestore.rules`, `firestore.dev.rules`, `apps/customer/test/firestore-rules.test.ts`, `docs/firestore-schema.md`.

**PR 2 — Bilingual Cleaner & Office UI, Settings & Phase C Close:**
- `apps/ops/src/staff/cleanerApi.ts`, `apps/ops/src/staff/JobDetailPage.tsx`, `apps/ops/src/staff/MyWeekPage.tsx`.
- `apps/ops/src/admin/lib/planner.ts`, `apps/ops/src/admin/pages/AdminPlannerPage.tsx`, `AdminPlannerPage.test.tsx`, `apps/ops/src/admin/pages/AdminSettingsPage.tsx`.
- `apps/ops/src/components/home/useTodayCrmData.ts`, `SalesAttentionGroup.tsx`, `BusinessHome.test.tsx`.
- `apps/ops/src/i18n/locales/en.json`, `apps/ops/src/i18n/locales/fr.json`.
- `docs/ACTIVE_CYCLE.md`, `docs/projects/P3-E62.md`, `docs/plans/P3-E62_PLAN.md`, `docs/reports/P3-E62-close-YYYY-MM-DD.md`.

### Persona Impact
- **P12 Lauren & P16 Ryan:** Zero-surprise rollout via `off` → `propose_only` → `hybrid_auto`, 3–5 min Undo safety net on `/today` & `/planner`, and visual before/after conflict resolution.
- **P1 Diane & P5 Sophie:** Accurate French delay SMS/email (`>= 15 min`) with no whipsaw.
- **P6 Gallagher, P14 Sylvie, P9 Mike:** Hard deadline (`latestEndTime` / `noAutoShift`) and `BLOCKED_WINDOW` protections halt & escalate without leaking private labels.
- **P8 Jasmine & P15 Daniel:** Full transit and 30-min Akwesasne/Snye bridge buffers preserved.
- **P10 Ahmed & P11 Brenda:** 48 px icon-first EN/FR `+15m / +30m / +45m / Done` controls and `old → new` alerts, with offline/forgotten-punch protection.

### Risks & Mitigations
- **Race condition between Undo and scheduled SMS dispatch:** `undoShiftCascade` and `shiftOverruns` both transition `shiftCascades/{id}.status` inside a Firestore transaction (`pending_undo` → `undone` vs `pending_undo` → `applied`), guaranteeing mutually exclusive execution (either SMS fires or Undo cancels it — never both).
- **Offline `depart` arriving late (`offlineQueue.ts`):** Reactive `depart` check compares `event.clientAtMs` / `serverAt` against today's date (`dateYmd === todayTorontoYmd`) and ignores historical/past-day offline flushes so yesterday's flushed punch never cascades today's schedule.
- **Duplicate alerts on repeated 5-min sweeps:** Stamp `overrunAlertedAt` on the source visit (or deduplicate by `sourceVisitId + trigger: 'unconfirmed_overrun'`) so Lauren/Ryan and the cleaner are prompted at most once per overrun.
- **Camelo write-through consistency:** Reuse `pushVisitToCamelo` logic when `scheduleSettings/writeThrough.mode === 'live'`, respecting the `freshnest-dev` `dry_run` guard and surfacing any failed sync on `/today`.

### Schema Audit
- `settings/policy` (Owner-only via `updatePolicySettings`): adds `autoShiftMode`, `autoShiftMaxMinutes`, `autoShiftClientNotifyMinMinutes`, `autoShiftUndoWindowMinutes`, `autoShiftRoundingMinutes`.
- `visits/{visitId}` (server-only write): adds optional `noAutoShift`, `latestEndTime`, `originalStartTime`, `originalEndTime`, `cumulativeShiftMinutes`, `clientDelayNotifiedAt`, `overrunAlertedAt`.
- `series/{seriesId}` (server-only write): adds optional `noAutoShift`, `latestEndTime`.
- `shiftCascades/{cascadeId}` *(new, office read / server-only write)*: `{ dateYmd, sourceVisitId, triggeredByUid, trigger, status, affectedVisits[], blockedVisits[], undoExpiresAt, clientNotificationsSentAt, resolvedBy, resolvedAt, createdAt, updatedAt, lastChange }`.

---

## Strategy 2 — Single Monolithic PR (Backend + Rules + Scheduled Functions + All UI Surfaces)

### Summary
Combine Strategy 1's PR 1 and PR 2 into a single PR landing the pure cascade engine, `validateAssignment()` updates, 4 new callables, reactive `timeClock` hook, scheduled overrun/SMS dispatcher, `firestore.rules` updates, and all 4 bilingual UI surfaces (`/me/jobs/:id`, `/today`, `/planner`, `/settings`) at once.

### Files Changed
- Identical to Strategy 1 PR 1 + PR 2 combined.

### Persona Impact
- Identical end state to Strategy 1, but bundles security rules + scheduled SMS automation + 4 UI surfaces in a single review.

### Risks & Mitigations
- Larger diff increases review friction and rollback blast radius if a UI tweak is needed after rules/functions deploy.

### Schema Audit
- Identical to Strategy 1.

---

## Strategy 3 — Phased 3-PR Incremental Rollout (PR 1: Propose-Only Engine & Office UI → PR 2: Hybrid Auto-Shift, Undo & Deferred Client SMS → PR 3: Proactive Cleaner Prompt & Scheduled Overrun Watcher)

### Summary
Split delivery into 3 sequential PRs:
1. **PR 1:** `propose_only` reactive cascade on late `depart` + `/today` & `/planner` Approve/Dismiss UI.
2. **PR 2:** `hybrid_auto` mode, 3–5 min Undo window, and scheduled deferred EN/FR client SMS dispatcher.
3. **PR 3:** Cleaner `/me/jobs/:id` `+15m/+30m/+45m/Done` prompt + scheduled `unconfirmed_overrun` watcher.

### Files Changed
- Same overall file set as Strategy 1, touched repeatedly across 3 PRs.

### Persona Impact
- Delays P10 Ahmed / P11 Brenda's proactive running-late buttons and P1 Diane / P5 Sophie's French delay notices until PR 2/3, reducing the real-world value of piloting `propose_only` in PR 1 (reactive-only `depart` catches delays only *after* a clean finishes).

### Risks & Mitigations
- Extra churn across `shiftCascades` schema, `firestore.rules`, and `AdminPlannerPage.tsx` across 3 PRs, whereas Strategy 1's 3-mode `autoShiftMode` toggle already lets Lauren pilot `propose_only` safely in production as soon as PR 2 lands.

### Schema Audit
- Same final schema as Strategy 1, added incrementally across 3 PRs.

---

## Recommendation

**Proceed with Strategy 1 (Phased 2-PR Delivery).** It keeps the transactional cascade engine, `validateAssignment()` client-deadline blocks, reactive/scheduled Cloud Functions, and `firestore.rules` cleanly isolated and emulator-tested in PR 1 (safely dark behind `autoShiftMode: 'off'`), then ships the complete bilingual cleaner and office experience in PR 2 so Lauren can immediately pilot `propose_only` before enabling `hybrid_auto`.

---

*Phase A Gate: Halted for human approval. Reply to approve Strategy 1 (or choose Strategy 2 / 3) to begin Phase B execution of P3-E62 PR 1.*
