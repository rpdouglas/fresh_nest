# P3-E46 Plan — Rule-Based Bulk Timesheet Approval

**Epic:** [`projects/P3-E46.md`](../projects/P3-E46.md) · **Status:** Phase A — Awaiting Human Approval

---

## Strategy 1 — Pure Client-Side Eligibility Engine + One-Click Confirm + Row Hold Badges *(Recommended)*

- **Summary:**
  Add a pure, deterministic `evaluateAutoApproval(...)` module in `apps/ops/src/lib/review.ts` (with `OFF_MINUTES = 15` and `PARTNER_DIFF_MINUTES = 5`) that classifies every unapproved `ReviewRow` as either `eligible: true` or held back with explicit `holdReasons`. Wire it into `ReviewView.tsx` with:
  1. A **Ready to approve** summary tile and a prominent **`Approve N within rules`** button (`min-h-[48px]`) in the toolbar that opens `<Confirm>` directly with all qualifying rows.
  2. Clear, compact hold-reason cues on non-qualifying rows (e.g. `Partner >5 min apart`, `Partner missing timesheet`, `Has note`, `Draft / hand-entered`, `Overlap match`) alongside the existing variance & incomplete-checklist callouts so Lauren/Ryan never wonder why a row was skipped.
  3. Safe comment hydration in `ReviewView.tsx`: track `notesStatus` (`idle | loading | ready | error`), fetch comments in chunks of 100 when `withComments.length > 100`, and hold any row with `(comments ?? 0) > 0` until comments finish loading cleanly (never auto-approve blindly on load or fetch error).
  4. Symmetric team-visit grouping across `[...data.shifts, ...data.otherShifts]` (using `shiftPartners` + same-place/overlapping fallback for `otherShifts`) with connected-component traversal for 3+ cleaner jobs, including already-approved partner timesheets in the ±5 min and partner ±15 min checks.
  5. Safe batch chunking (100 IDs per call) in `PayrollEditor.tsx`'s `<Confirm>` so approving >100 entries in a busy pay period succeeds cleanly against `MAX_IDS = 100` in `functions-ops`.
- **Files changed:**
  - `apps/ops/src/lib/review.ts` — export `PARTNER_DIFF_MINUTES = 5`, `AutoApprovalHold`, `AutoApprovalRowResult`, `evaluateAutoApproval(...)` (pure, zero side effects).
  - `apps/ops/src/components/ReviewView.tsx` — chunked comment loader with `notesStatus`, `evaluateAutoApproval` memo, `ready to approve` summary tile, **`Approve N within rules`** button (`min-h-[48px]`), concise hold-reason pills on held rows, updated legend copy.
  - `apps/ops/src/components/PayrollEditor.tsx` — chunk `approve` payloads >100 IDs into sequential `timesheetAction` calls (respecting `MAX_IDS = 100`) and aggregate `ActionResult[]`.
  - `apps/ops/src/lib/review.test.ts` — exhaustive unit tests covering every boundary condition (±15m vs ±16m, solo, 2-cleaner & 3-cleaner teams, ±5m start/end/duration exact vs 6m fail, already-approved partner, missing/open/rejected/off-schedule partner, incomplete checklist, DRAFT/non-TimeCard, overlap match, human comment vs system comment, TimeCard note, comments loading/error, duplicate timesheets on same shift).
  - `apps/ops/src/components/ReviewView.test.tsx` — component tests verifying button count, disabled-while-loading-comments safety, hold-reason display, and `<Confirm>` handoff.
  - `apps/ops/e2e/tests/timesheets.spec.ts` (and `apps/ops/e2e/fake-camelo.ts` if needed for a multi-cleaner fixture) — E2E test confirming one-click bulk approval only approves qualifying rows and logs each approval to the change log.
- **Persona impact:**
  - **P12 Lauren & P16 Ryan:** Approves all clean timesheets in 2 clicks (button → confirm), sees exact hold reasons on every exception row, and keeps full `scheduleChangeLog` compliance.
  - **P3 Margaret standard:** 48px touch targets on the new button, WCAG AA amber/neutral contrast on hold cues, responsive wrapping on mobile.
  - **Staff / Customer apps:** Zero impact on `apps/customer` or `/me/*`.
- **Risks:**
  - *Low:* Race condition if someone edits a timesheet in Camelo between page load and confirm click (same as existing `Approve selected`; Camelo still enforces `WAITING` states server-side and logs exact before/after snapshots).
  - *Low:* Existing E2E tests query `getByRole('button', { name: 'Approve', exact: true })` and `Approve N selected` — keeping our new button label distinct (`Approve N within rules`) guarantees zero selector collisions.
- **Schema audit:**
  - Zero Firestore schema changes. Zero `firestore.rules` or `storage.rules` changes. Zero `functions-ops` deploys required.

---

## Strategy 2 — Client-Side "Select Qualifying" Helper (Two-Step Select → Approve Selected)

- **Summary:**
  Build the same `evaluateAutoApproval(...)` rule engine in `apps/ops/src/lib/review.ts`, but instead of a direct `Approve N within rules` button, add a **`Select N within rules`** button that checks the checkboxes for qualifying rows; the user then clicks the existing **`Approve N selected`** button.
- **Files changed:**
  - `apps/ops/src/lib/review.ts` + `review.test.ts`
  - `apps/ops/src/components/ReviewView.tsx` + `ReviewView.test.tsx`
  - `apps/ops/src/components/PayrollEditor.tsx` (100-ID chunking)
  - `apps/ops/e2e/tests/timesheets.spec.ts`
- **Persona impact:**
  - **P12 Lauren & P16 Ryan:** Lets the user uncheck one row out of the qualifying set before confirming, at the cost of an extra step every pay period (select → scroll/inspect → approve selected → confirm).
- **Risks:**
  - *Low:* Doesn't directly match the requested single-button approve workflow, and without explicit hold badges users may still need to inspect unticked rows manually.
- **Schema audit:**
  - Zero Firestore schema or rules changes.

---

## Strategy 3 — Server-Side Eligibility Re-Verification Endpoint (`functions-ops`) + Client Preview

- **Summary:**
  Implement the eligibility engine in a shared helper (or mirrored in `functions-ops/src/routes/timesheet-actions.ts`) with a new `action: 'approveQualified'` API route that re-fetches shifts, timesheets, checklists, and comments fresh from Camelo at click time, validates every rule server-side, and approves only rows that still qualify. Client still runs the preview locally to show `<Confirm>`.
- **Files changed:**
  - `functions-ops/src/routes/timesheet-actions.ts` + `functions-ops/src/core.test.ts` (new `approveQualified` action + live Camelo re-fetch)
  - `apps/ops/src/lib/review.ts` + `review.test.ts`
  - `apps/ops/src/components/ReviewView.tsx` + `PayrollEditor.tsx`
  - `apps/ops/e2e/tests/timesheets.spec.ts`
- **Persona impact:**
  - **P12 Lauren & P16 Ryan:** Strongest protection against concurrent Camelo edits mid-review, at the cost of slower approval latency (extra multi-page Camelo round-trip on every click).
- **Risks:**
  - *Medium:* Re-fetching 7 days of shifts + timesheets + comments on click risks hitting Camelo's 15-second latency ceiling (`partners.ts` history), requires deploying `functions-ops` (breaking the Phase 1 goal of leaving `functions-ops` untouched when unnecessary), and duplicates eligibility logic across two separate package trees (`apps/ops` vs isolated `functions-ops`).
- **Schema audit:**
  - Zero Firestore schema or rules changes; requires `functions-ops` API surface change.

---

## Recommendation

**Strategy 1** is recommended: it delivers the exact one-click button with `<Confirm>` safety, zero backend latency/deploy risk, complete transparency on held rows, and full unit + component + E2E test coverage.
