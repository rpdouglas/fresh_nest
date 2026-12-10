# P3-E50 Plan — Duplicate Partner Timesheet for Missing Teammate

**Epic:** [`projects/P3-E50.md`](../projects/P3-E50.md) · **Status:** ✅ Approved & Executed (Strategy 1, 2026-12-10)

---

## Strategy 1 — Atomic Server Duplication in `timesheet-actions.ts` + Shared `autoApprove` Overlap Coverage + `ReviewView` Dual Entry Points *(Recommended)*

### Summary
Extend `POST /api/timesheet-actions` (`action: "create"`) in `functions-ops` with optional `copiedFrom` metadata so duplicating a partner's timesheet executes **atomically in one server request**: (1) checks Camelo for any existing active overlapping timesheet for that employee (preventing double-entries across concurrent tabs or double-clicks), (2) creates the `DRAFT` timesheet via `draftTimesheet`, (3) automatically attaches the Camelo audit comment (`createComment`), and (4) writes a single enriched `scheduleChangeLog` entry (`after.copiedFromTimesheetId`, `after.copiedFromEmployee`). Pair this with a pure partner-duplication selector in `apps/ops/src/lib/partnerDuplicate.ts`, Pass 2 overlap-matched partner coverage in `@freshnest/shared` (`autoApprove.ts`), and P3-E47 `attendanceQuery` cross-checking in `ReviewView.tsx` and `PayrollEditor.tsx`.

- **Zero Firestore security rules changes & zero `firebase.json` changes:** Reuses `POST /api/timesheet-actions`, `scheduleChangeLog` (`after` map), and `POST /api/attendance` (`action: "list"`).
- **Works identically for both 2-click Confirm and staggered pre-filled `TimesForm`:** Because `copiedFrom` rides on the `create` payload, even when a staggered shift opens `<TimesForm>` first so Lauren/Ryan can adjust the end time before clicking Review → Confirm, the resulting draft still receives the overlap check, automatic Camelo attribution comment, and `scheduleChangeLog` attribution.
- **Graceful partial-failure handling:** If `draftTimesheet` succeeds in Camelo and the follow-up `createComment` call hiccups, the server still returns `ok: true` with the created timesheet ID and records a non-fatal warning note so retrying never creates a second duplicate draft.

### Files Changed

**Shared Pure Rule Engine (`packages/shared/` & `functions-ops/src/shared/`):**
- `packages/shared/src/domain/autoApprove.ts` — Update Pass 2 (multi-cleaner visit evaluation):
  - When a partner shift in `visitShiftIds` has no direct `referenceObject.shiftId` entry in `activeSheetsByShift`, check whether that partner's `assignee.id` has an active (non-`REJECTED`, non-`LeaveRequest`, non-On-Call) unlinked timesheet overlapping `[shift.startTime, shift.endTime]` (assigned deterministically to the shift of greatest overlap, matching `apps/ops/src/lib/review.ts`).
  - Include unapproved overlap-matched partner sheets in `visitUnapprovedSheets` so whole-visit hold (`2c`) switches the clocked-in cleaner's reason from `partner_missing` (`Waiting for {Name}'s timesheet`) to `partner_flagged` (`Partner held: {Name}`) while the duplicated draft is unapproved.
  - Include approved overlap-matched partner sheets in `partnerCompleted` (`2a`/`2b`) so once the office manually approves the duplicated draft, it participates in the `±teamSpreadMinutes` check and allows the clocked-in cleaner to become `✓ Clean`.
- `packages/shared/src/domain/autoApprove.test.ts` — Unit tests covering:
  - Unapproved duplicated draft (`referenceObject: null`) overlapping partner shift → first cleaner transitions from `partner_missing` to `partner_flagged` (`Partner held: {Name}`), both held.
  - Approved duplicated draft (`referenceObject: null`, `state: 'APPROVED'`) within `±5m` → first cleaner becomes `eligible: true` (`✓ Clean`).
  - Approved duplicated draft with `>5m` spread → first cleaner held with `team_start_spread` / `team_end_spread`.
- `functions-ops/src/shared/autoApprove.ts` — Synced byte-for-byte from `packages/shared/src/domain/autoApprove.ts` (verified by existing parity test in `functions-ops/src/core.test.ts`).

**Backend (`functions-ops/`):**
- `functions-ops/src/routes/timesheet-actions.ts` — Enhance `createDraft`:
  - Accept optional `copiedFrom: { timesheetId: string; employeeName?: string | null }`.
  - When `copiedFrom` is provided, query Camelo `timesheets` for the target window `[from, to]` before mutating and refuse (`ok: false`, logged to `scheduleChangeLog`) if `employeeId` already has a non-`REJECTED`, non-`LeaveRequest` timesheet overlapping `[from, to]`.
  - After `draftTimesheet` succeeds, when `copiedFrom` is provided, automatically call `createComment` on the new timesheet ID with `"Duplicated from {employeeName}'s timesheet ({timesheetId})\n({email}, via the reports site)"`.
  - Record `copiedFromTimesheetId` and `copiedFromEmployee` inside `ChangeEntry.after` in `scheduleChangeLog`.
- `functions-ops/src/core.test.ts` — Unit tests for `create` with `copiedFrom`:
  - Creates draft + posts Camelo `TIMESHEET` comment + writes `copiedFrom*` to `changeLog`.
  - Refuses duplicate creation when an active overlapping timesheet already exists for that employee, while allowing creation if the only existing overlapping entry is `REJECTED` or `LeaveRequest`.
  - Survives a `createComment` network error after `draftTimesheet` succeeds without reporting the draft creation as failed.

**Frontend (`apps/ops/`):**
- `apps/ops/src/lib/partnerDuplicate.ts` *(new)* — Pure helper computing partner duplication actions:
  - `findMissingPartnersForRow(row, data, attendanceByPersonDay)`: for an unapproved row in the upper table, returns eligible missing partner targets (completed non-rejected/non-leave/non-On-Call source sheet; partner shift has an assignee, is not On Call, and has zero active linked or overlapping timesheets), flagging `sameSchedule: boolean` (`startTime` & `endTime` match) and `absence: AttendanceRecord | null`.
  - `findPartnerSourcesForMissingShift(missingShift, data, teamSpreadMinutes, attendanceByPersonDay)`: for an uncovered shift in **Scheduled but no timesheet**, inspects completed active partner timesheets on the visit (both unapproved and `APPROVED`/`PROCESSED`), picking direct-Confirm (`mode: 'confirm'`) when scheduled start/end match and completed partner timestamps agree within `teamSpreadMinutes`, or `mode: 'form'` (pre-filled `<TimesForm>` with explanation note) when staggered or when 2+ completed partners differ by `> teamSpreadMinutes`.
  - Uses the missing partner's `shift.group` (falling back to source `sheet.group`) and `shift.client ?? sheet.client` / `shift.jobSite ?? sheet.jobSite`.
- `apps/ops/src/lib/partnerDuplicate.test.ts` *(new)* — Unit tests for 2-cleaner match, already-approved partner source, staggered shifts, 3-cleaner visits (2 missing partners; 2 completed partners within `≤5m` vs `>5m`), open/rejected/existing-overlap suppression, role/position preservation, and P3-E47 absence attachment.
- `apps/ops/src/components/PayrollEditor.tsx` — Extend `Pending` (`action: 'create'`) and `TimesForm`:
  - Support optional `copiedFrom?: { timesheetId: string; employeeName: string }` and `absenceWarning?: string | null` on `create` pending items, plus an optional `notice?: string | null` banner on `TimesForm` (used when opening pre-filled for staggered shifts or `>5m` multi-partner spread).
  - Display `"Duplicated from {Name}'s actual clock-in/out times (a note will also be saved in Camelo)"` and any amber **P3-E47 absence warning** inside `<Confirm>`, with `min-h-[48px]` action buttons and light-only Fresh Nest tokens.
  - Format `copiedFromEmployee` in `ChangeLog` `outcome(e)` (`"… (duplicated from {Name})"`).
- `apps/ops/src/components/ReviewView.tsx` — Wire partner duplication & attendance check:
  - Query `attendanceQuery(periodStart, addDays(periodStart, 6), token)` (enabled when `!!token`, zero Camelo calls).
  - Render **`Duplicate for {Partner}`** button(s) (`min-h-[48px]`) + optional amber **`Absence logged`** badge on eligible upper-table rows.
  - Render **`Duplicate {Partner}'s times`** button (`min-h-[48px]`) + optional amber **`Absence logged`** badge alongside `Create timesheet` in **Scheduled but no timesheet**.
- `apps/ops/src/components/ReviewView.test.tsx` & `apps/ops/e2e/tests/timesheets.spec.ts` (or `auto-approve.spec.ts` / `fake-camelo.ts`) — Component tests for 2-click Confirm, staggered `TimesForm` fallback, Attendance warning badge/callout, and Playwright E2E flow verifying `draftTimesheet` + `createComment` + badge transition from `Waiting for …` to `Partner held: …`.

**Docs (Phase C close):**
- `docs/firestore-schema.md` (§17.1 note documenting optional `after.copiedFromTimesheetId` and `after.copiedFromEmployee` keys on `action: 'create'` entries in `scheduleChangeLog`), `docs/ACTIVE_CYCLE.md`, `docs/reports/P3-E50-close-YYYY-MM-DD.md`, and `user-guide/` if applicable.

### Persona Impact
- **P12 Lauren Arsenault:** Instant 2-click Draft duplication with automatic Camelo + `scheduleChangeLog` attribution, role-safe position selection, staggered-shift protection, and P3-E47 absence warnings.
- **P16 Ryan:** Full office workflow parity with server-enforced concurrent-tab duplicate prevention and actor-attributed audit records.
- **P3 Margaret:** `min-h-[48px]` touch targets, `≥16px` warning/dialog body text, WCAG AA contrast on light-only tokens.

### Risks & Mitigations
- **Concurrent double-creation by Lauren & Ryan:** Mitigated by server-side Camelo overlap check inside `createDraft` when `copiedFrom` is set, plus client-side query invalidation (`onChanged()`).
- **Partial failure if `createComment` fails after `draftTimesheet` succeeds:** Server catches `createComment` errors separately, still returns `ok: true` for the created draft (with a visible note warning), and logs the outcome so the user does not re-submit and create a second timesheet.
- **Shared `autoApprove.ts` drift:** Guarded by the existing byte-for-byte parity test in `functions-ops/src/core.test.ts`.

### Schema Audit
- **Zero new collections, zero new top-level fields, zero `firestore.rules` / `firestore.dev.rules` changes, zero index changes.**
- Reuses existing `scheduleChangeLog/{autoId}` (§17.1), where `after` is already `map | null`, adding optional map keys `copiedFromTimesheetId: string` and `copiedFromEmployee: string | null` on duplicated drafts.
- Reads existing `scheduleAttendance` (§17.12) via `POST /api/attendance` (`action: 'list'`).

---

## Strategy 2 — Browser-Chained `create` + `comment` (Zero `functions-ops` Route Changes)

### Summary
Leave `functions-ops/src/routes/timesheet-actions.ts` completely untouched and orchestrate duplication purely in the React client (`PayrollEditor.tsx`): when the user clicks **"Yes, add"** in `<Confirm>`, the browser first calls `POST /api/timesheet-actions` `{ action: 'create', ... }`, reads `results[0].id`, and then fires a second request `POST /api/timesheet-actions` `{ action: 'comment', timesheetId: id, content: ... }`. Still ship `partnerDuplicate.ts`, the `autoApprove.ts` overlap update, and `ReviewView.tsx` buttons/attendance badges.

### Files Changed
- Same `packages/shared`, `functions-ops/src/shared/autoApprove.ts` (synced), and `apps/ops` files as Strategy 1, **minus** `functions-ops/src/routes/timesheet-actions.ts`.

### Persona Impact
- **P12 & P16:** Same happy-path UI, but weaker audit reliability and no protection if two office tabs submit for the same missing partner simultaneously.

### Risks & Mitigations
- **Non-atomic audit trail:** If the browser tab closes, loses cellular signal, or hits token expiry between the `create` request and the `comment` request, the draft is created in Camelo *without* the `"Duplicated from…"` audit note, and `scheduleChangeLog` has no `copiedFromTimesheetId` record.
- **Two separate `scheduleChangeLog` entries (`create` + `comment`)** per duplication instead of one cohesive record, plus **no server-side overlap guard** against concurrent tabs.

### Schema Audit
- Zero Firestore schema or rules changes (`scheduleChangeLog` records generic `create` and `comment` rows without `copiedFrom*` metadata).

---

## Strategy 3 — Dedicated `POST /api/timesheet-duplicate` Endpoint Fetching Source & Shift Server-Side

### Summary
Add a new dedicated route `functions-ops/src/routes/timesheet-duplicate.ts` (`POST /api/timesheet-duplicate`, `action: 'duplicate'`) accepting `{ sourceTimesheetId, partnerShiftId, overrideFrom?, overrideTo? }` that re-fetches both the source timesheet and the target shift from Camelo on the server, derives position/client/site server-side, checks overlaps, calls `draftTimesheet` + `createComment`, and logs a new `action: 'duplicate'` type in `scheduleChangeLog` with a new top-level `copiedFromTimesheetId` column.

### Files Changed
- `functions-ops/src/routes/timesheet-duplicate.ts` *(new)*, `functions-ops/src/index.ts`, `functions-ops/src/stores.ts`, `functions-ops/src/firestore.ts`.
- All `packages/shared` and `apps/ops` files from Strategy 1, plus new `Pending` union branch `{ action: 'duplicate', ... }` in `PayrollEditor.tsx` and new API client wrapper in `apps/ops/src/api.ts`.
- `docs/firestore-schema.md` (§17.1 top-level schema change).

### Persona Impact
- Same end-user UX for P12 Lauren and P16 Ryan, with slightly slower Confirm execution due to extra Camelo GraphQL round-trips (`timesheet(id)` + `shift(id)`) before `draftTimesheet`.

### Risks & Mitigations
- **Unnecessary surface expansion before Camelo retirement:** Adds a new API endpoint, new `ChangeEntry` top-level schema fields, and extra Camelo API reads per click, while still needing `overrideFrom` / `overrideTo` parameters anyway to support staggered shifts edited through `<TimesForm>`.

### Schema Audit
- Modifies §17.1 `scheduleChangeLog` top-level document shape with `action: 'duplicate'` and new top-level field(s) (no rules changes needed, as `scheduleChangeLog` is server-only).

---

## Recommendation

**Strategy 1** is recommended:
1. **Atomic & audit-complete:** Performs the server-side Camelo overlap guard, `draftTimesheet`, automatic Camelo note (`createComment`), and `scheduleChangeLog` attribution (`after.copiedFromTimesheetId` / `after.copiedFromEmployee`) in a single server request — honoring P12 Lauren's compliance floor.
2. **Unified code path for 2-click and staggered visits:** Riding on `action: 'create'` with optional `copiedFrom` means both the instant 2-click `<Confirm>` flow and the staggered-shift `<TimesForm>` → `<Confirm>` flow share one clean pipeline.
3. **Zero rules, hosting, or top-level schema churn:** Keeps `functions-ops` lean per ADR-022 while upgrading `@freshnest/shared`'s `evaluateAutoApprove` so hold badges transition cleanly (`Waiting for {Name}'s timesheet` → `Partner held: {Name}` → `✓ Clean` once approved).

---

> **Phase A Gate:** Halting here for human review and approval. Please reply to approve **Strategy 1** (or select **Strategy 2** / **Strategy 3**, or request changes) before Phase B execution begins.
