# P3-E47 Plan — Employee Attendance & Absenteeism Tracker

**Epic:** [`projects/P3-E47.md`](../projects/P3-E47.md) · **Status:** ✅ Approved & Executed (Strategy 1 + rules, 2026-12-09)

---

## Strategy 1 — Server-Only `scheduleAttendance` API (`functions-ops`) + Bilingual `/attendance` View + Shared Quick-Log Modal *(Recommended)*

### Summary
Mirror the proven `scheduleFeedback` (`functions-ops` + Firestore Admin SDK) architecture with a new server-only `scheduleAttendance` collection and `POST /api/attendance` route (`requireOffice` against live `admins/{email}`), paired with a fully bilingual EN/FR **Team → Attendance** (`/attendance`) page and a shared `LogAbsenceModal` triggered from `/today`, `/live`, `/schedule`, `/attendance`, and `Ctrl/⌘-K`.

- Uses Camelo's active employee list (`employeesQuery`) so every scheduled cleaner works on day 1, while automatically capturing `employeeEmail` server-side from `deps.people` (`PeopleCache`) so records migrate seamlessly when Camelo is retired in Phase 3.
- Computes per-cleaner **Absence rate** (`absentDays / (workedDays + absentDays)`) for ≤90-day windows by reusing the cached `periodQuery` batch pattern from `FeedbackView.tsx`.
- Ships cleanly in a single coherent PR with full unit tests (backend, Firestore emulator, frontend logic/UI, i18n parity) and Playwright E2E coverage (`attendance.spec.ts`).

### Files Changed

**Backend (`functions-ops/` & config):**
- `functions-ops/src/stores.ts` — Add `AttendanceRecord`, `AttendanceStore`, `MemoryAttendance` (with `create`, `createMany`, `get`, `findActiveByEmployeeDate`, `update`, `list`).
- `functions-ops/src/firestore.ts` — Add `FirestoreAttendance` targeting server-only collection `scheduleAttendance` (single-field `date` range query — no custom composite index required; atomic duplicate check per `(employeeId, date)`).
- `functions-ops/src/routes/attendance.ts` *(new)* — Zod-validated `handleAttendance` (`list`, `create` single or consecutive multi-day up to 14 days with `409` duplicate response containing existing record, `update`, `remove` soft-delete), gated by `requireOffice`, enriching `employeeEmail` from `deps.people`.
- `functions-ops/src/api.ts`, `functions-ops/src/core.ts`, `functions-ops/src/index.ts`, `functions-ops/src/dev.ts` — Wire `attendance?: AttendanceStore` in `Deps`, register `{ path: "attendance", for: "office", handle: handleAttendance }` in `ROUTES`, instantiate `FirestoreAttendance` in prod and `MemoryAttendance` in local dev.
- `functions-ops/src/core.test.ts` & `functions-ops/src/emulator/firestore.test.ts` — Unit & emulator tests for validation, multi-day creation, duplicate `409`, soft-delete, office-only authorization (`403` for cleaners), and `firebase.json` rewrite parity.
- `firebase.json` — Add `{ "source": "/api/attendance", "function": { "functionId": "scheduleApi", "region": "us-central1" } }` rewrite under `freshnest-ops`.
- `firestore.rules` & `firestore.dev.rules` *(requires explicit human approval in PR)* — Add explicit `match /scheduleAttendance/{docId} { allow read, write: if false; }` alongside the existing 11 `schedule*` server-only rules (matching `COMPLIANCE.md` §4 defence-in-depth).

**Frontend (`apps/ops/`):**
- `apps/ops/src/types.ts` — Add `AttendanceRecord`, `AttendanceType`, `AttendanceScope`, `AttendanceNotice`, `AttendanceCoverage`, and `'attendance'` to `View`.
- `apps/ops/src/api.ts` & `apps/ops/src/lib/queries.ts` — Add `attendanceAction` helper, `attendanceQuery(from, to, token)`, and `attendanceChanged()` cache invalidator.
- `apps/ops/src/lib/hubs.ts`, `apps/ops/src/lib/routes.ts`, `apps/ops/src/reports.ts`, `apps/ops/src/lazyReports.ts` (+ existing tests `hubs.test.ts`, `routes.test.ts`) — Register `/attendance` canonical route (`view: 'attendance'`, single-page `team` hub so `HubTabs` stays hidden).
- `apps/ops/src/lib/attendance.ts` & `apps/ops/src/lib/attendance.test.ts` *(new)* — Pure business logic: date ranges (`30`, `90`, `365`, `ytd`), filtering, per-cleaner rollup (`total`, `byType`, `shortNotice`, `noShows`, `dayOfWeekCounts`, `coveredForOthers`, `workedDays`, `absenceRate`, `thresholdLevel`: `none` | `watch` | `flag`), overall KPIs, and formula-safe CSV export.
- `apps/ops/src/components/attendance/LogAbsenceModal.tsx` *(new)* — Accessible (`AdminDialog`), bilingual EN/FR quick-log & edit modal supporting optional `Through date`, pre-fill props (`employee`, `date`, `hoursMissed`, `affectedClients`), inline Ontario ESA/PIPEDA medical-privacy reminder, and duplicate `409` → "Edit existing entry" recovery.
- `apps/ops/src/components/attendance/AttendanceView.tsx` & `AttendanceView.test.tsx` *(new)* — Bilingual EN/FR **Team → Attendance** page: period/filter bar, KPI strip, sortable per-cleaner summary table (with absence rate, day-of-week chips, `Covered for others`, Watch/Flag badges), chronological log with edit & soft-delete confirmation, and CSV export.
- `apps/ops/src/components/layout/OfficeNav.tsx` & `OfficeNav.test.tsx` — Add **Attendance** under **Team** (desktop sidebar + mobile `Menu` sheet).
- `apps/ops/src/components/layout/OfficeCommandPalette.tsx` & `OfficeCommandPalette.test.tsx` — Add `Attendance` navigation item and `Log absence` quick action.
- `apps/ops/src/components/home/TodayKpiStrip.tsx` & `apps/ops/src/components/DashboardView.tsx` — Add `+ Log absence` quick action button on `/today`.
- `apps/ops/src/components/LiveView.tsx`, `apps/ops/src/components/TeamsView.tsx`, `apps/ops/src/components/GroupCard.tsx`, `apps/ops/src/components/WeekReports.tsx` — Add unobtrusive `Log absence` quick-log trigger on cleaner cards/rows (pre-filling cleaner, date, and scheduled hours/clients).
- `apps/ops/src/components/PunctualityView.tsx` — Add cross-link to `/attendance` in the header/summary strip.
- `apps/ops/src/App.tsx` — Wire `attendance` view (`ownData = true`, bilingual title), shared `LogAbsenceModal` state & pre-fill callback across `/today`, `/live`, `/schedule`, `/attendance`, and `⌘K`.
- `apps/ops/src/i18n/locales/{en,fr}.json` — Full EN/FR translations for nav, palette, `/attendance` page, modal, categories, notices, coverage outcomes, thresholds, and privacy notice (`i18n.test.ts` verified).
- `apps/ops/e2e/server.ts` & `apps/ops/e2e/tests/attendance.spec.ts` *(new)* — Wire `MemoryAttendance` in E2E harness and cover quick-log from `/live`, multi-day log, duplicate guard, edit/remove, per-cleaner stats, and mobile layout.

**Docs (Phase C close):**
- `docs/firestore-schema.md` (§17.12 `scheduleAttendance`), `docs/COMPLIANCE.md` (12 server-only `schedule*` collections + Ontario ESA/PIPEDA attendance note), `docs/ACTIVE_CYCLE.md`, `docs/reports/P3-E47-close-YYYY-MM-DD.md`, and `user-guide/` update.

### Persona Impact
- **P12 Lauren & P16 Ryan:** ~10-second logging from any operational screen, instant longitudinal absenteeism & coverage visibility, CSV export, and auditability.
- **P7 / P13 / P14 / P15:** Fair absence rate (% of scheduled workdays), caregiver/notice context, recognition for covering shifts, and strict no-diagnosis privacy guardrail.
- **P3 / P11:** 16px body text, 48px tap targets, WCAG AA contrast, full EN/FR support.

### Risks & Mitigations
- **Camelo rate limits when computing Absence Rate:** Capped to ≤90-day windows (matching `FeedbackView`'s `RATE_MAX_DAYS = 90`), batched 4 weeks at a time through TanStack Query's shared `periodQuery` cache; if Camelo fails, attendance counts still render cleanly with `–` in the rate column.
- **Duplicate race condition on concurrent submits:** Server checks active `(employeeId, date)` before writing; `firestore.rules` change explicitly flagged for human approval before merge (per `GEMINI.md` / `COMPLIANCE.md` §4).
- **Existing E2E tests (`reports.spec.ts`, `phone.spec.ts`, `live.spec.ts`):** New `Log absence` buttons use distinct accessible labels and do not alter existing selectors; full `npm run test:ops:e2e` verified before close.

### Schema Audit
- **1 new server-only collection:** `scheduleAttendance/{autoId}` (strictly `allow read, write: if false` in `firestore.rules` & `firestore.dev.rules`).
- **Zero modifications** to existing `bookings`, `staff`, `jobs`, `auditLog`, or `schedule*` documents.
- **No composite Firestore indexes needed** (`where("date", ">=", from).where("date", "<=", to)` uses automatic single-field index; active duplicate check filters in-memory on the single day's docs or single-field `date == d`).

---

## Strategy 2 — Two-PR Phased Rollout (Core Tracker First, Quick-Log Triggers & Rate Second)

### Summary
Split Strategy 1 into two sequential PRs:
- **PR 1:** `functions-ops` `scheduleAttendance` API + `firestore.rules` + `firebase.json` + bilingual `/attendance` page (counts, filters, multi-day create, edit/soft-delete, day-of-week chips, `Covered for others`, Watch/Flag badges, CSV export).
- **PR 2:** Cross-app `LogAbsenceModal` quick-log buttons on `/today`, `/live`, `/schedule`, and `⌘K` + `Punctuality` cross-link + Camelo worked-days Absence Rate calculation.

### Files Changed
Same file footprint as Strategy 1, divided across PR 1 (backend + `/attendance` core) and PR 2 (cross-app quick-log triggers + worked-days rate).

### Persona Impact
- **P12 & P16:** Gets `/attendance` into production faster, but lacks the 10-second `/live` and `/schedule` quick-log workflow and absence rate until PR 2 merges.

### Risks & Mitigations
- **Lower per-PR review size**, making rules sign-off in PR 1 very small.
- **Tradeoff:** Slight extra churn refactoring the modal out of `AttendanceView` into `App.tsx` in PR 2, plus two CI/deploy cycles.

### Schema Audit
Identical to Strategy 1 (`scheduleAttendance` server-only collection, zero changes to existing collections).

---

## Strategy 3 — Native Firestore `attendance` Collection + `functions/` Audit Trigger

### Summary
Store attendance records directly in a new top-level Firestore collection `attendance/{docId}` (office read/write with `lastChange` stamp in `firestore.rules`), add an `auditAttendance` trigger in `functions/` writing to `auditLog`, and build `/attendance` inside `apps/ops/src/admin/` using direct client Firestore SDK reads/writes while still reading Camelo employees via `functions-ops` for the picker.

### Files Changed
- `packages/shared/src/types/attendance.ts` & `packages/shared/src/domain/audit.ts` — Shared types + `AUDIT_CONFIG` entry.
- `firestore.rules` & `firestore.dev.rules` — Office read/create/update rules with `lastChangeOk()` and `allow delete: if false`.
- `functions/src/triggers/audit.ts` — Add `auditAttendance` Firestore trigger.
- `apps/ops/src/admin/pages/AdminAttendancePage.tsx`, hooks, `OfficeNav.tsx`, `OfficeCommandPalette.tsx`, `TodayKpiStrip.tsx`, `LiveView.tsx`, `WeekReports.tsx`, `i18n/locales/{en,fr}.json`.

### Persona Impact
- **P12 Lauren:** Attendance edits appear directly inside `Admin → Audit Log` (`/audit`) right away.
- **P16 Ryan / Testing:** Introduces a split-brain data path — client SDK writes to `attendance` while Camelo employee lookups & worked-days come from `functions-ops`, meaning the local `apps/ops/e2e` pretend-Camelo harness (`dev:` token, no Firebase emulator) cannot exercise Attendance CRUD end-to-end without stubbing Firestore.

### Risks & Mitigations
- **Higher blast radius:** Touches `functions/` (`codebase: "default"`), `packages/shared`, `firestore.rules` (complex client-write validation rules instead of simple server-only deny), and `apps/ops` simultaneously.
- **Duplicate enforcement harder:** Client-side duplicate check is racy without a server endpoint or deterministic doc ID (which complicates soft-delete + re-logging on the same date).
- **E2E gap:** Cannot be tested cleanly in `apps/ops/e2e` without mocking Firestore.

### Schema Audit
- New top-level client-accessible `attendance` collection with `lastChange` stamp + new `auditLog` entries via `auditAttendance` trigger.

---

## Recommendation

**Strategy 1** is strongly recommended:
1. Keeps all operational Camelo-linked trackers (`scheduleFeedback`, `scheduleLiveHandled`, `scheduleAttendance`) behind one uniform, server-validated, office-only `functions-ops` boundary with atomic duplicate checks and zero client-SDK rule complexity.
2. Works identically in production, local dev, and `apps/ops/e2e` Playwright tests.
3. Stores `employeeEmail` from day 1 so migrating attendance records to unified `staff` records in Phase 2/3 is trivial.
4. Delivers the complete 10-second logging workflow (`/today`, `/live`, `/schedule`, `⌘K`, `/attendance`) in one cohesive bilingual release.

---

> **Phase A Gate:** Halting here for human review and approval. Reply to approve **Strategy 1** (or pick Strategy 2 / 3 / request edits) before any code or security rules are touched.
