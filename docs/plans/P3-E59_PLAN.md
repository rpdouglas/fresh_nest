# P3-E59 Plan — Wave B1b-2: Availability & Ontario Time Off, Derived Native Timesheets & Unified `notify()`

**Epic:** [`projects/P3-E59.md`](../projects/P3-E59.md) · **Status:** ✅ Executed (Strategy 1 — PR 1 #129 + PR 2)  
**Created:** 2026-12-21 · **Personas:** P9 Mike, P11 Brenda, P14 Sylvie, P13 Marcus, P12 Lauren, P16 Ryan  
**Operating Rule:** Camelo stays 100% live and untouched.

---

## Strategy 1 — Phased 2-PR Delivery: PR 1 (Shared Availability/Notification/Timesheet Domain, `timeOff` Callables, Derived `timesheets`, Unified `notify()`, Rules & Schema) & PR 2 (Bilingual `/time-off` Inbox, `/me/profile` Availability & Time Off, `/today` Alerts & Phase C Close) *(Recommended)*

### Summary
Follow our proven 2-PR cadence (`P3-E54`, `P3-E56`, `P3-E57`, `P3-E58`):
- **PR 1 — Backend, Pure Domain, Derived Timesheets, Unified `notify()`, Rules & Schema:**
  1. **Shared Pure Domains (`packages/shared/src/domain/`):**
     - `availability.ts` + `availability.test.ts`: 4-state availability types, Ontario ESA leave types (`vacation`, `sick`, `family_responsibility`, `personal`, `unpaid`), date-range validation/overlap, and `resolveDayAvailability()` preserving P9 Mike's privacy.
     - `notifications.ts` + `notifications.test.ts`: `isQuietHoursToronto()` (21:00–07:00 America/Toronto), `resolveNotificationChannels()` (SMS opt-in + quiet-hours fallback + urgent bypass).
     - `timeClock.ts` + `timeClock.test.ts`: add `deriveNativeTimesheet()` pure helper.
  2. **Cloud Functions (`functions/`):**
     - `functions/src/lib/notify.ts` + `functions/test/notify.test.ts`: unified `notify()` router wrapping existing Twilio `sendSms`, Resend `sendEmail`, and in-app `notifications`, logging every attempt to `notificationDeliveries`.
     - `functions/src/callable/timeOff.ts` + `functions/test/timeOff.test.ts`: `saveMyWeeklyAvailability`, `requestTimeOff`, `cancelMyTimeOffRequest`, `reviewTimeOffRequest` (notifying cleaner via `notify()`).
     - Update `functions/src/callable/timeClock.ts` + `functions/test/timeClock.test.ts`: atomically derive & upsert `timesheets/{uid}_{safeVisitKey}` when recording time events.
  3. **Security Rules & Schema (`firestore.rules`, `firestore.dev.rules`, `firestore-rules.test.ts`, `docs/firestore-schema.md`):**
     - Add rules for `timeOffRequests`, `timesheets`, and `notificationDeliveries` (keep `firestore.dev.rules` byte-for-byte identical per `F15`).
     - Document §17.20 `timeOffRequests`, §17.21 `timesheets`, §17.22 `notificationDeliveries` in `docs/firestore-schema.md`.
- **PR 2 — Bilingual Office & Cleaner UI, `/today` Alerts & Phase C Close:**
  1. **Office Bilingual **Team → Time Off** (`/time-off` + `⌘K`):**
     - `apps/ops/src/admin/lib/timeOff.ts`, `apps/ops/src/admin/pages/AdminTimeOffPage.tsx` + `AdminTimeOffPage.test.tsx`: Pending Approval Inbox (Approve / Decline + optional note), History, and Crew Availability overview (never exposing P9 Mike's private `blockedWindows` labels).
     - Wire into `navRegistry.ts` (**Team** group, 13 primary items), `adminRoutes.ts`, `AdminWorkspace.tsx`, `navRegistry.test.ts`.
  2. **Cleaner `/me/profile` Weekly Availability & Time Off:**
     - `apps/ops/src/staff/AvailabilityTimeOffSection.tsx` + `AvailabilityTimeOffSection.test.tsx` mounted inside `ProfilePage.tsx` (keeps 4-tab bottom nav clean on 390 px phones).
  3. **`/today` Needs Attention Alerts:**
     - Surface pending time-off request count (link to `/time-off`) and any failed `notificationDeliveries` in the last 24 h on `/today`.
  4. **Symmetric EN/FR copy (`en.json`, `fr.json`) + Phase C close docs.**

### Files Changed

**PR 1 — Domain, Callables, `notify()`, Derived Timesheets, Rules & Schema:**
- `packages/shared/src/domain/availability.ts` *(new)*, `availability.test.ts` *(new)*, `notifications.ts` *(new)*, `notifications.test.ts` *(new)*, `timeClock.ts`, `timeClock.test.ts`, `packages/shared/src/index.ts`.
- `functions/src/lib/notify.ts` *(new)*, `functions/src/callable/timeOff.ts` *(new)*, `functions/src/callable/timeClock.ts`, `functions/src/index.ts`.
- `functions/test/notify.test.ts` *(new)*, `functions/test/timeOff.test.ts` *(new)*, `functions/test/timeClock.test.ts`.
- `firestore.rules`, `firestore.dev.rules`, `apps/customer/test/firestore-rules.test.ts`, `docs/firestore-schema.md`.

**PR 2 — Bilingual UI, `/today` Alerts & Phase C Close:**
- `apps/ops/src/admin/lib/timeOff.ts` *(new)*, `apps/ops/src/admin/pages/AdminTimeOffPage.tsx` *(new)*, `AdminTimeOffPage.test.tsx` *(new)*.
- `apps/ops/src/staff/AvailabilityTimeOffSection.tsx` *(new)*, `AvailabilityTimeOffSection.test.tsx` *(new)*, `apps/ops/src/staff/ProfilePage.tsx`.
- `apps/ops/src/lib/navRegistry.ts`, `navRegistry.test.ts`, `apps/ops/src/admin/adminRoutes.ts`, `apps/ops/src/admin/AdminWorkspace.tsx`, `apps/ops/src/components/home/` (pending time-off & 24 h delivery failure alert).
- `apps/ops/src/i18n/locales/en.json`, `apps/ops/src/i18n/locales/fr.json`.
- `docs/ACTIVE_CYCLE.md`, `docs/projects/P3-E59.md`, `docs/plans/P3-E59_PLAN.md`, `docs/reports/P3-E59-close-YYYY-MM-DD.md`.

### Persona Impact
- **P9 Mike, P11 Brenda, P14 Sylvie, P13 Marcus:** Bilingual self-service availability & Ontario ESA leave requests with private blocked windows intact and quiet-hours-safe notifications.
- **P12 Lauren & P16 Ryan:** Centralized Time Off approval inbox, crew availability overview, delivery failure visibility on `/today`, and native derived `timesheets` ready for Wave B2/C.

### Risks & Mitigations
- **Notification spam or quiet-hours violation:** Pure `isQuietHoursToronto()` unit-tested across EST/EDT boundaries; non-urgent SMS falls back cleanly to email/in-app during 21:00–07:00 Toronto time.
- **P9 Mike privacy leak:** Office Crew Availability reads only `staff.availability` (`available` / `preferred` / `unavailable`) and approved `timeOffRequests`, never `constraints.blockedWindows[].label`.
- **Security rules auto-deploy (ADR-018):** Isolated in PR 1 with full Firestore emulator rules test coverage.

### Schema Audit
- `staff/{uid}.availability`: `Array<{ dayOfWeek: 0..6, state: 'available' | 'preferred' | 'unavailable', startTime?: string | null, endTime?: string | null }>`
- `timeOffRequests/{id}` (office + own read; server write): `uid`, `staffName`, `staffLanguage`, `startDateYmd`, `endDateYmd`, `leaveType`, `note`, `status`, `createdAt`, `reviewedAt`, `reviewedBy`, `officeNote`, `lastChange`.
- `timesheets/{uid}_{safeVisitKey}` (office + own read; server write): `uid`, `visitKey`, `source`, `status` (`open` | `submitted`), `arrivedAtMs`, `departedAtMs`, `breakMinutes`, `workedMinutes`, `geofenceFlagged`, `geofenceReasons`, `eventCount`, `updatedAt`, `lastChange`.
- `notificationDeliveries/{id}` (office read; server write): `recipientUid`, `recipientEmail`, `recipientPhone`, `channel` (`sms` | `email` | `in_app`), `templateKey`, `language`, `urgent`, `status`, `error`, `createdAt`.

---

## Strategy 2 — Single Monolithic PR

### Summary
Combine PR 1 (backend callables, `notify()`, derived `timesheets`, `firestore.rules`) and PR 2 (bilingual `/time-off`, `/me/profile` availability/time-off, `/today` alerts) into one large PR.

### Files Changed
- Identical to Strategy 1 PR 1 + PR 2 combined.

### Persona Impact
- Same end state, but couples security-rules auto-deploy with two new UI surfaces and notification routing in a single large PR.

### Risks & Mitigations
- Higher review & rollback complexity compared to Strategy 1.

### Schema Audit
- Identical to Strategy 1.

---

## Strategy 3 — Availability & Time Off Only (Defer `notify()` & Derived Timesheets to `P3-E60`)

### Summary
Deliver only `W1-4` Availability & Time Off in `P3-E59`, pushing `notify()` and derived `timesheets` into Wave B2 (`P3-E60`).

### Files Changed
- Subset of Strategy 1 without `notify.ts` or derived `timesheets`.

### Persona Impact
- Delays bilingual approval notifications for P11/P14 and delays Wave B1 dual-run timesheet parity checks.

### Risks & Mitigations
- Bloats Wave B2 (`P3-E60`), which is already the largest scheduler epic.

### Schema Audit
- Adds only `timeOffRequests` in `P3-E59`.

---

## Recommendation

**Proceed with Strategy 1 (Phased 2-PR Delivery).** It isolates security rules (`timeOffRequests`, `timesheets`, `notificationDeliveries`), unified `notify()`, derived timesheets, and callables in PR 1 with full unit & emulator coverage, then lands the bilingual Office `/time-off` inbox, `/me/profile` availability/time-off UI, and `/today` alerts cleanly in PR 2.

---

*Phase A Gate: Halted for human approval. Reply to approve Strategy 1 (or choose Strategy 2 / 3) to begin Phase B execution of P3-E59 PR 1.*
