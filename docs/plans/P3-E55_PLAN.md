# P3-E55 Plan — Timesheet Date Editing (`ops.freshnestco.ca`)

**Epic:** [`projects/P3-E55.md`](../projects/P3-E55.md) · **Status:** ✅ Approved & Executed (Strategy 1, 2026-12-20)  
**Created:** 2026-12-20 · **Personas:** P12 Lauren Arsenault (Owner), P16 Ryan (Manager)

---

## Strategy 1 — Single Date Picker + ±31-Day Guardrail + Dual-Period Change Log (`afterFromMs`) + Context Warnings *(Recommended)*

### Summary
Add a native `<input type="date">` picker to `TimesForm` when editing an existing timesheet in **both Payroll (`PayrollView`) and Timesheet Review (`ReviewView`)**, across all editable states (`DRAFT`, `SUBMITTED`, `REJECTED`, `APPROVED`; `PROCESSED` stays locked). Preserve automatic next-day rollover when `End ≤ Start`. Relax the `functions-ops` `updateTimes` date-move guardrail from ±1 day (`DAY_MS`) to **±31 days** (`31 * DAY_MS`), surface clear date diffs plus cross-period and shift-linked warnings in `Confirm`, and index `afterFromMs` alongside `sheetFromMs` in `scheduleChangeLog` so cross-period moves appear in **both** the source and destination pay periods' Change Logs with zero new Firestore composite indexes and zero `firestore.rules` changes.

### Files Changed

**Backend (`functions-ops/src/`):**
- `functions-ops/src/routes/timesheet-actions.ts`
  - Add `const MAX_UPDATE_MOVE_DAYS = 31;` and relax the `updateTimes` guardrail from `> DAY_MS` to `> MAX_UPDATE_MOVE_DAYS * DAY_MS`, returning `"The start can move by at most 31 days"` when exceeded.
- `functions-ops/src/routes/timesheets.ts`
  - Add `referenceObject { __typename ... on TimeCard { shiftId } }` to `TIMESHEETS_QUERY` so `PayrollView` knows whether an entry is linked to a scheduled shift (matching `/api/timesheet-review`).
- `functions-ops/src/firestore.ts`
  - Extend `StoredEntry` with `afterFromMs?: number | null`.
  - In `FirestoreLog.write()`, populate `afterFromMs: entry.after?.from ? Date.parse(entry.after.from) : null`.
  - In `FirestoreLog.list()`, run a second single-field range query on `afterFromMs` (`>= lo` and `< hi`, covered by Firestore's automatic single-field index — no composite index needed) in parallel with `sheetFromMs` and `legacy`, merging into `byId` to deduplicate same-period edits.
  - Strip `afterFromMs` in `plain()`.
- `functions-ops/src/stores.ts`
  - Update `MemoryLog.list()` to match entries where either `sheetFrom` **or** `after.from` falls in `[lo, hi)`, keeping dev/unit test parity with `FirestoreLog`.

**Frontend (`apps/ops/src/`):**
- `apps/ops/src/types.ts`
  - Add optional `referenceObject?: { __typename?: string; shiftId?: string | null; note?: string | null } | null` onto `Timesheet` (narrowing duplication with `ReviewSheet`).
- `apps/ops/src/components/PayrollEditor.tsx`
  - Add `allowDateChange?: boolean` to `TimesFormProps`. When `true` (and `days` is not provided), render a `<label>Date <input type="date" required ... /></label>` input alongside `Start` and `End`.
  - Update `describe()` for `action: 'update'`:
    - Detect `dateChanged = local(p.from) !== local(s.from)` (using `s.timezone || TZ` for `s.from` and `TZ` for `p.from`).
    - When `dateChanged`, set title to `'Change the date and times on this entry in Camelo?'` and include dates on both `Now:` and `New:` lines (`Now: Tue Oct 6 · 9:00 AM – 12:00 PM (3h 00m)` / `New: Wed Oct 7 · 9:00 AM – 12:00 PM (3h 00m)`).
    - Compute `crossPeriod = dateChanged && fridayOf(local(p.from)) !== fridayOf(local(s.from, s.timezone || TZ))`. When true, surface a prominent amber warning in `Confirm` stating the entry will move to the `dayLabel(fridayOf(newDate))` pay period and leave the current view.
    - When `dateChanged && s.referenceObject?.shiftId`, include a brief note stating the entry is linked to a scheduled shift on `dayLabel(oldDate)` and moving the timesheet does not move the shift in Camelo.
    - Keep the existing approved-entry note.
  - Update `ChangeLog`'s `outcome()` formatter: when `e.action === 'update'` and `e.before?.from` and `e.after?.from` have different Toronto dates, display `<oldDay> <oldSpan> → <newDay> <newSpan>`.
- `apps/ops/src/components/PayrollView.tsx`
  - Pass `allowDateChange={!!form.entry}` to `<TimesForm>` and update the edit title from `Edit times:` to `Edit entry:` (or keep clear date context).
- `apps/ops/src/components/ReviewView.tsx`
  - Pass `allowDateChange` to `<TimesForm>` in `form?.kind === 'edit'`.

**Tests:**
- `functions-ops/src/core.test.ts` — Update the existing `> DAY_MS` test to verify moves within ±31 days succeed (including across pay-period boundaries) and moves > 31 days fail cleanly without calling Camelo; verify `MemoryLog.list()` returns cross-period moves in both source and destination periods without duplicating same-period edits.
- `functions-ops/src/emulator/firestore.test.ts` — Verify `FirestoreLog` writes `afterFromMs`, strips it on read, and returns a cross-period edit in both periods (and deduplicates same-period edits).
- `apps/ops/src/components/PayrollEditor.test.tsx` (or `ReviewView.test.tsx` / new focused unit test) — Test date picker rendering on edit, overnight rollover with changed date, `Confirm` date diff + cross-period warning + shift-linked note, and `ChangeLog` date formatting.
- `apps/ops/e2e/tests/timesheets.spec.ts` — Add E2E assertion for editing a timesheet's date.

**Docs (Phase C close):**
- `docs/firestore-schema.md` (§17.1: document storage-only `afterFromMs: number | null` on `scheduleChangeLog`)
- `docs/ACTIVE_CYCLE.md`
- `docs/reports/P3-E55-close-YYYY-MM-DD.md`

### Persona Impact
- **P12 Lauren Arsenault (Owner):** Can fix wrong-day clock-ins and Friday/Thursday pay-period boundary errors directly in Payroll or Timesheet Review without leaving `ops.freshnestco.ca` or recreating entries; sees explicit cross-period, approved-entry, and shift-linked warnings before confirming; sees full audit trail in both pay periods.
- **P16 Ryan (Manager):** Same frictionless date-edit workflow in Timesheet Review and Payroll, with `PROCESSED` entries safely locked.
- **P3 Margaret / Accessibility:** Uses native `<input type="date">` with visible label, 48px Confirm buttons, and `text-base` (16px) warning copy.

### Risks & Mitigations
- **Accidental fat-finger year/month change:** Mitigated by the ±31-day backend cap, explicit before/after date diff in `Confirm`, and a prominent amber cross-period warning whenever the entry leaves the current 7-day pay period.
- **Stale UI after moving an entry out of the current period:** `PayrollView` and `ReviewView` already reload/invalidate the current period on `onDone(true)`, cleanly removing the moved entry from the current week.
- **DST transitions when moving a date across spring-forward / fall-back:** `zonedIso(date, time, TZ)` already recomputes the exact `America/Toronto` UTC offset (`-04:00` vs `-05:00`) for the target date.
- **Invoiced client-days affected by moving an approved entry:** `InvoicingView` already compares live hours/amounts against `scheduleInvoiced` and flags `"Changed since invoiced"`.
- **Camelo rejecting a date move on certain linked entries:** `updateTimes` already surfaces Camelo's GraphQL `errors[].fullMessage` directly in `Confirm` and logs failed attempts in `scheduleChangeLog`.

### Schema Audit
- **`scheduleChangeLog/{autoId}` (§17.1):** Adds one optional storage-only index field `afterFromMs: number | null` (mirrors existing `sheetFromMs`, stripped on read by `plain()`).
- **Indexes:** Covered automatically by Firestore's default single-field index on `afterFromMs` — **zero `firestore.indexes.json` changes**.
- **Security rules:** `scheduleChangeLog` is strictly server-only (`allow read, write: if false`) — **zero `firestore.rules` or `firestore.dev.rules` changes**.
- **No invented client-facing Firestore fields.**

---

## Strategy 2 — Pay-Period-Scoped Day Dropdown (±7 Days) & Single-Period Audit Log

### Summary
Reuse `TimesForm`'s existing `days` `<select>` dropdown (populated with the 7 days of the currently viewed Friday–Thursday pay period) on edit in both `PayrollView` and `ReviewView`. Relax the backend `updateTimes` cap from `1 * DAY_MS` to `7 * DAY_MS`. Because an entry cannot leave its current pay period, `FirestoreLog` and `MemoryLog` need no `afterFromMs` dual query and `Confirm` needs no cross-period warning.

### Files Changed
- `functions-ops/src/routes/timesheet-actions.ts` — Relax `DAY_MS` → `7 * DAY_MS`.
- `functions-ops/src/routes/timesheets.ts` — Add `referenceObject` for shift-linked note (optional).
- `apps/ops/src/components/PayrollEditor.tsx` — Show before/after dates in `Confirm` and `ChangeLog` when date changes.
- `apps/ops/src/components/PayrollView.tsx` & `apps/ops/src/components/ReviewView.tsx` — Pass `days={p.days}` / `days={days}` to `TimesForm` on edit.
- Unit tests in `functions-ops/src/core.test.ts` and `apps/ops/`.

### Persona Impact
- **P12 Lauren & P16 Ryan:** Handles intra-week date fixes quickly, **but fails on Friday/Thursday pay-period boundary mistakes** (e.g., Thursday night clock-in logged on Friday morning or vice versa) and wrong-week entries — forcing manual reject + recreate or switching to Camelo.

### Risks & Mitigations
- Lowest implementation complexity, but leaves the highest-friction payroll edge case (cross-period moves) unsolved and does not match the `/grill-me` requirements.

### Schema Audit
- Zero Firestore schema, index, or rules changes.

---

## Strategy 3 — Date Picker + Automatic Reject-and-Recreate for Shift-Linked Entries

### Summary
Same `<input type="date">` picker and ±31-day cap as Strategy 1 for unlinked (hand-entered) timesheets, **but** when the date changes on a shift-linked timesheet (`referenceObject?.shiftId`), the backend automatically calls `rejectTimesheet` on the original entry and `draftTimesheet` on the new date with an explanatory Camelo comment — preventing a timesheet from remaining linked to a scheduled shift on a different day.

### Files Changed
- All Strategy 1 files, plus branching orchestration in `functions-ops/src/routes/timesheet-actions.ts` (fetching full client/site/group metadata on `update`, chaining `rejectTimesheet` → `draftTimesheet` → `createComment`, and handling partial failures).

### Persona Impact
- **P12 Lauren & P16 Ryan:** Breaks on `APPROVED` entries (Camelo cannot reject approved timesheets), strips original `TimeCard` metadata and existing Camelo comments, turns the replacement into a `DRAFT` (requiring re-approval), and forces `autoApprove` to hold it (`referenceObject: null`).

### Risks & Mitigations
- **Non-atomic partial failure:** If `rejectTimesheet` succeeds and `draftTimesheet` fails, the cleaner's hours are left rejected with no replacement.
- **Unnecessary complexity** when Camelo's native `updateTimesheet` handles date updates cleanly in a single atomic mutation.

### Schema Audit
- Same as Strategy 1 (`afterFromMs` on `scheduleChangeLog`), plus extra `create`/`reject` audit log complexity.

---

## Recommendation

**Proceed with Strategy 1.** It delivers full flexibility (including Friday/Thursday pay-period boundary fixes) in a single atomic Camelo `updateTimesheet` call, preserves `APPROVED` state and existing comments/metadata, adds zero Firestore composite indexes or rules changes, and provides clear safety guardrails (±31-day cap, explicit date diff, cross-period warning, shift-linked note, and dual-period Change Log visibility).

---

*Phase A Gate: Halted for human approval. Reply to approve Strategy 1 (or choose Strategy 2 / 3) to begin Phase B execution.*
