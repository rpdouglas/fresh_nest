# P3-E60 Plan — Wave B2a: Native Office Scheduler Core, `validateAssignment()`, Recurring Series & Spotfinder

**Epic:** [`projects/P3-E60.md`](../projects/P3-E60.md) · **Status:** ✅ Executed (Strategy 1 — PR 1 #131 + PR 2)  
**Created:** 2026-12-22 · **Personas:** P12 Lauren, P16 Ryan, P7 Carla, P8 Jasmine, P9 Mike, P11 Brenda, P13 Marcus, P14 Sylvie, P15 Daniel  
**Operating Rule:** Camelo stays 100% live and untouched (`/schedule` unchanged; Camelo write-through follows in `P3-E61`).

---

## Strategy 1 — Phased 2-PR Delivery: PR 1 (Pure `scheduler.ts` Validator/Spotfinder/Series Engine, Planner Callables, Rules & Schema) & PR 2 (Bilingual `/planner` Board, Composer Modal, Spotfinder Drawer & Phase C Close) *(Recommended)*

### Summary
Follow our proven 2-PR cadence (`P3-E54`–`P3-E59`):
- **PR 1 — Pure Scheduler Engine, Server Callables, Rules & Schema:**
  1. **Shared Pure Engine (`packages/shared/src/domain/scheduler.ts` + `scheduler.test.ts`):**
     - `validateAssignment()` enforcing all 4 hard blocks (`OVERLAP`, `MIN_DURATION_60M`, `TIME_OFF`, `BLOCKED_WINDOW` with zero label leakage) and all 5 overridable warnings (`DAILY_MAX_10H`, `WEEKLY_OT_44H`, `EARNINGS_CAP`, `DRIVE_BUFFER` incl. Akwesasne/Snye/Cornwall Island 30 min bridge override, `WEEKLY_UNAVAILABLE`).
     - `generateSeriesDates()` (8-week horizon for `weekly` / `biweekly` / `every_4_weeks`).
     - `findSpotfinderSlots()` ("Fit it for me" 08:00–15:00 slot finder for 1 or 2 cleaners across 60/90/120/180/240 min durations).
  2. **Cloud Functions (`functions/src/callable/planner.ts` + `functions/test/planner.test.ts`):**
     - `saveNativeVisit` (server-side `validateAssignment()`, atomic `auditLog` + `lastChange`, opt-in bilingual `notify()` with `urgent: dateYmd === todayYmd`).
     - `createRecurringSeries` (8-week horizon materialization, skipping hard-blocked dates cleanly and reporting skipped dates).
     - `updateRecurringSeries` (`this_visit`, `this_and_following`, `whole_series` edit scopes).
     - `cancelNativeVisit` (soft-cancel + optional `notify()`).
  3. **Security Rules & Schema (`firestore.rules`, `firestore.dev.rules`, `firestore-rules.test.ts`, `docs/firestore-schema.md`):**
     - Open scoped reads on `visits` (office + `request.auth.uid in resource.data.assignedUids`; server-only write) and `series` (office read; server-only write).
     - Keep `firestore.dev.rules` byte-for-byte identical (`F15`).
     - Document §17.23 `visits` (expanded) and §17.24 `series` in `docs/firestore-schema.md`.
- **PR 2 — Bilingual `/planner` UI, Composer, Spotfinder & Phase C Close:**
  1. **Office Planner Data & Page (`apps/ops/src/admin/lib/planner.ts`, `apps/ops/src/admin/pages/AdminPlannerPage.tsx` + `AdminPlannerPage.test.tsx`):**
     - Week-by-cleaner grid (`Mon–Sat` + `Sun` if visits exist, plus **Unassigned** row), Prev / This Week / Next Week switcher, `All` / `Published` / `Draft` filter.
     - Visit & Recurring Series Composer (`AdminDialog`) with live client-side `validateAssignment()` badges (red hard-blocks vs amber overridable warnings + reason input), edit-scope selector when editing a series occurrence, and explicit **"Notify assigned cleaners"** checkbox (checked by default for published visits within 14 days, unchecked for drafts).
     - **"Fit it for me" Spotfinder** modal/drawer returning ranked zero-hard-block slots with 1-click **"Use this slot"**.
  2. **Navigation & Routes:** Wire `/planner` under **Operations** (`Scheduler (Beta)` / `Planificateur (Bêta)`) in `navRegistry.ts`, `adminRoutes.ts`, `AdminWorkspace.tsx`, `navRegistry.test.ts`.
  3. **Symmetric EN/FR copy (`en.json`, `fr.json`) + Phase C close docs.**

### Files Changed

**PR 1 — Engine, Callables, Rules & Schema:**
- `packages/shared/src/domain/scheduler.ts` *(new)*, `scheduler.test.ts` *(new)*, `packages/shared/src/index.ts`.
- `functions/src/callable/planner.ts` *(new)*, `functions/src/index.ts`, `functions/test/planner.test.ts` *(new)*.
- `firestore.rules`, `firestore.dev.rules`, `apps/customer/test/firestore-rules.test.ts`, `docs/firestore-schema.md`.

**PR 2 — Bilingual `/planner` UI & Phase C Close:**
- `apps/ops/src/admin/lib/planner.ts` *(new)*, `apps/ops/src/admin/pages/AdminPlannerPage.tsx` *(new)*, `AdminPlannerPage.test.tsx` *(new)*.
- `apps/ops/src/lib/navRegistry.ts`, `navRegistry.test.ts`, `apps/ops/src/admin/adminRoutes.ts`, `apps/ops/src/admin/AdminWorkspace.tsx`.
- `apps/ops/src/i18n/locales/en.json`, `apps/ops/src/i18n/locales/fr.json`.
- `docs/ACTIVE_CYCLE.md`, `docs/projects/P3-E60.md`, `docs/plans/P3-E60_PLAN.md`, `docs/reports/P3-E60-close-YYYY-MM-DD.md`.

### Persona Impact
- **P12 Lauren & P16 Ryan:** Complete bilingual native scheduler with real-time rule validation, recurring series, and Spotfinder — without touching live Camelo ops.
- **P7–P15 Staff:** Hard-protected overlaps, time-off, and P9 Mike's private blocked windows; advisory OT/ODSP/bridge-buffer safeguards; bilingual quiet-hours-safe schedule-change alerts.

### Risks & Mitigations
- **Client/server validation drift:** Both `/planner` and `planner.ts` import the exact same pure `validateAssignment()` from `packages/shared/src/domain/scheduler.ts` (auto-synced into `functions/src/shared/`).
- **Series edit unintended blast radius:** `updateRecurringSeries` defaults to `this_visit` and never mutates past dates (`dateYmd < todayYmd`).
- **Security rules auto-deploy (ADR-018):** Isolated in PR 1 with full Firestore emulator rules test coverage.

### Schema Audit
- `visits/{visitId}` (office + assigned cleaners read; server-only write): `clientId`, `siteId`, `clientName`, `siteName`, `address`, `dateYmd`, `startTime`, `endTime`, `durationMinutes`, `status` (`draft` | `published` | `cancelled`), `assignedUids`, `seriesId`, `notes`, `overrideReason`, `rev`, `createdAt`, `updatedAt`, `lastChange`.
- `series/{seriesId}` (office read; server-only write): `clientId`, `siteId`, `clientName`, `siteName`, `address`, `cadence` (`weekly` | `biweekly` | `every_4_weeks`), `startDateYmd`, `endDateYmd`, `startTime`, `endTime`, `durationMinutes`, `assignedUids`, `status` (`active` | `paused` | `cancelled`), `notes`, `createdAt`, `updatedAt`, `lastChange`.

---

## Strategy 2 — Single Monolithic PR

### Summary
Combine PR 1 (shared validator/Spotfinder engine, planner callables, `firestore.rules`) and PR 2 (bilingual `/planner` board, composer modal, Spotfinder drawer) into one large PR.

### Files Changed
- Identical to Strategy 1 PR 1 + PR 2 combined.

### Persona Impact
- Same end state, but mixes security rules + 4 new Cloud Functions with a complex scheduling board in a single large review.

### Risks & Mitigations
- Higher review & rollback complexity compared to Strategy 1.

### Schema Audit
- Identical to Strategy 1.

---

## Strategy 3 — Single-Visit Planner First (Defer Recurring `series` & Spotfinder to `P3-E61`)

### Summary
Build only single-visit creation + `validateAssignment()` in `P3-E60`, deferring recurring `series` and "Fit it for me" Spotfinder to `P3-E61`.

### Files Changed
- Subset of Strategy 1 without `series` callables/collection or Spotfinder.

### Persona Impact
- **P12 Lauren:** Most Fresh Nest residential clients are recurring (`weekly` / `biweekly`), so a planner without recurring `series` cannot realistically shadow a real week.

### Risks & Mitigations
- Overloads `P3-E61` (which already carries Camelo write-through + Open Shifts/Swaps + E-Agreement activation).

### Schema Audit
- Adds only `visits` in `P3-E60`.

---

## Recommendation

**Proceed with Strategy 1 (Phased 2-PR Delivery).** It isolates the pure `validateAssignment()` / Spotfinder / series engine, server callables, and `visits` + `series` security rules in PR 1 with full unit & emulator tests, then lands the bilingual `/planner` board, composer, and Spotfinder cleanly in PR 2.

---

*Phase A Gate: Halted for human approval. Reply to approve Strategy 1 (or choose Strategy 2 / 3) to begin Phase B execution of P3-E60 PR 1.*
