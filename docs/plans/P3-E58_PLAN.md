# P3-E58 Plan — Wave B1b-1: Bilingual Cleaner Workspace, Native Time Clock & Offline Visit Photos

**Epic:** [`projects/P3-E58.md`](../projects/P3-E58.md) · **Status:** ✅ Executed (Strategy 1 — PR 1 #127 + PR 2)  
**Created:** 2026-12-21 · **Personas:** P11 Brenda, P14 Sylvie, P10 Ahmed, P15 Daniel, P7–P9/P13 Staff, P12 Lauren, P16 Ryan  
**Operating Rule:** Camelo stays 100% live and untouched (read-only queries only).

---

## Strategy 1 — Phased 2-PR Delivery: PR 1 (Shared Time Clock Domain, Callables `getMyCleanerWeek` & `recordTimeEvent`, Rules & Schema) & PR 2 (Bilingual `/me/week`, `/me/jobs/:id`, Offline Queue, EXIF-Stripped Visit Photos & Phase C Close) *(Recommended)*

### Summary
Follow our proven 2-PR cadence (`P3-E54`, `P3-E56`, `P3-E57`):
- **PR 1 — Backend, Shared Domain, Security Rules & Emulator Tests:**
  1. **Shared Pure Domain (`packages/shared/src/domain/timeClock.ts` + tests):**
     - `TimeEventType`, `TimeEventRecord`, `VisitPhotoCategory`, `VisitPhotoRecord`, `CleanerShiftCard`, `CleanerWeekResponse`.
     - `haversineMeters()`, `evaluateGeofence()` (250 m flag-only), `deriveVisitClockState()`, `isAccessNoteWindow()` (today/tomorrow Toronto calendar date check).
  2. **Cloud Functions (`functions/`):**
     - `functions/src/callable/cleanerWeek.ts`: `getMyCleanerWeek` (reads live Camelo shifts for `staff/{uid}.cameloEmployeeId` via read-only GraphQL + merges native `visits`, enriches with native `sites` + today/tomorrow `sites/{id}/private/access`, attaches existing `timeEvents` and `visitPhotos` for those visits).
     - `functions/src/callable/timeClock.ts`: `recordTimeEvent` (Zod validation, deterministic `clientEventId` idempotency, server-side 250 m geofence calculation, `serverAt: FieldValue.serverTimestamp()`, append-only write to `timeEvents`).
     - Unit tests: `functions/test/cleanerWeek.test.ts` & `functions/test/timeClock.test.ts`.
  3. **Security Rules & Schema (`firestore.rules`, `firestore.dev.rules`, `storage.rules`, `docs/firestore-schema.md`):**
     - Open scoped reads on `timeEvents` (office + own `uid`, server-only write) and `visitPhotos` (office + own `uid` read, own append-only create with `uploadedAt == request.time`).
     - Add `visitPhotos/{visitKey}/{uid}/{fileName}` rule in `storage.rules` (image/*, ≤5 MB, staff write own folder, office read all).
     - Emulator tests in `apps/customer/test/firestore-rules.test.ts` + `storage-rules.test.ts` (if present) and `F15` parity check.
- **PR 2 — Bilingual Cleaner UI (`/me/week`, `/me/jobs/:id`), IndexedDB Offline Queue, EXIF-Stripped Photos & Phase C Close:**
  1. **Offline Queue & Photo Compression (`apps/ops/src/staff/`):**
     - `offlineQueue.ts` + `offlineQueue.test.ts`: IndexedDB store for cached week snapshot, queued `timeEvents`, and queued JPEG `visitPhotos` blobs (resilient to 30+ photos), plus `navigator.storage.persist()` and auto-flush on `online`.
     - `photoCapture.ts` + `photoCapture.test.ts`: client-side canvas JPEG re-encode stripping EXIF/GPS metadata.
     - `cleanerApi.ts`: typed `httpsCallable` wrappers (`getMyCleanerWeek`, `recordTimeEvent`) + Firebase Storage upload + Firestore `visitPhotos` metadata create.
  2. **Bilingual Cleaner Pages (`apps/ops/src/staff/`):**
     - `MyWeekPage.tsx` + `MyWeekPage.test.tsx`: week navigation, day-grouped shift cards, offline banner, 48 px tap targets.
     - `JobDetailPage.tsx` + `JobDetailPage.test.tsx`: tap-to-navigate, 48 px tap-to-reveal today/tomorrow access codes, prominent Clock In/Out + optional On the way & Break buttons, flag-only >250 m / no-GPS reason chips, and EXIF-stripped Before/After/Issue photo capture + gallery.
  3. **Role-Aware `StaffShell.tsx` & E2E Update:**
     - Cleaners/leads/supervisors land on `/me/week` with 4 bottom tabs (`My Week`, `My Leads`, `Updates`, `Profile`) + pending-sync badge; contractors keep `/me/leads` with 3 tabs.
     - Update `apps/customer/e2e/fsm.spec.ts` (cleaner lands on `/me/week`, navigates to `/me/leads` & `/me/profile`) and `apps/ops/src/i18n/locales/{en,fr}.json` (100% key parity).
  4. **Phase C Close Docs:** `ACTIVE_CYCLE.md`, `P3-E58.md`, `P3-E58_PLAN.md`, `docs/reports/P3-E58-close-YYYY-MM-DD.md`.

### Files Changed

**PR 1 — Domain, Callables, Rules & Schema:**
- `packages/shared/src/domain/timeClock.ts` *(new)*, `timeClock.test.ts` *(new)*, `packages/shared/src/index.ts`.
- `functions/src/callable/cleanerWeek.ts` *(new)*, `functions/src/callable/timeClock.ts` *(new)*, `functions/src/index.ts`.
- `functions/test/cleanerWeek.test.ts` *(new)*, `functions/test/timeClock.test.ts` *(new)*.
- `firestore.rules`, `firestore.dev.rules`, `storage.rules`, `apps/customer/test/firestore-rules.test.ts`, `apps/customer/test/storage-rules.test.ts` *(if present)*.
- `docs/firestore-schema.md` (document `timeEvents` fields & `visitPhotos` collection).

**PR 2 — Bilingual Cleaner UI, Offline Queue, Photos & Phase C Close:**
- `apps/ops/src/staff/offlineQueue.ts` *(new)*, `offlineQueue.test.ts` *(new)*, `photoCapture.ts` *(new)*, `photoCapture.test.ts` *(new)*, `cleanerApi.ts` *(new)*.
- `apps/ops/src/staff/MyWeekPage.tsx` *(new)*, `MyWeekPage.test.tsx` *(new)*, `JobDetailPage.tsx` *(new)*, `JobDetailPage.test.tsx` *(new)*.
- `apps/ops/src/components/layout/StaffShell.tsx`, `apps/ops/src/i18n/locales/en.json`, `apps/ops/src/i18n/locales/fr.json`.
- `apps/customer/e2e/fsm.spec.ts`.
- `docs/ACTIVE_CYCLE.md`, `docs/projects/P3-E58.md`, `docs/plans/P3-E58_PLAN.md`, `docs/reports/P3-E58-close-YYYY-MM-DD.md`.

### Persona Impact
- **P11 Brenda, P14 Sylvie, P15 Daniel, P10 Ahmed:** Full bilingual mobile week view, offline-resilient time clock with flag-only 250 m geofence, safe tap-to-reveal door codes, and EXIF-stripped offline photo uploads.
- **P12 Lauren & P16 Ryan:** Verifiable server-timestamped native `timeEvents` and `visitPhotos` ready for the 1-crew dual-run pilot without disturbing Camelo.

### Risks & Mitigations
- **Camelo API outage or unlinked `cameloEmployeeId`:** `getMyCleanerWeek` degrades gracefully with a clear bilingual message ("Ask Lauren to link your Camelo profile") and still returns any native visits.
- **Offline duplicate punches:** Deterministic `clientEventId` doc ID in `recordTimeEvent` guarantees idempotency across retries.
- **Mobile IndexedDB eviction:** Best-effort `navigator.storage.persist()` + explicit pending-sync count banner in `StaffShell` so cleaners know when punches/photos are queued.
- **Security rules auto-deploy (ADR-018):** Isolated in PR 1 with full Firestore + Storage emulator test coverage.

### Schema Audit
- `timeEvents/{uid}_{clientEventId}` (server-only write; office + own read): `uid`, `visitKey`, `source` (`camelo` | `native`), `eventType`, `clientEventId`, `deviceAtMs`, `serverAt`, `lat`, `lng`, `accuracyM`, `geofenceDistanceM`, `geofenceFlagged`, `geofenceReason`, `siteId`, `lastChange`.
- `visitPhotos/{photoId}` (office + own read; own append-only create): `photoId`, `visitKey`, `uid`, `staffName`, `category` (`before` | `after` | `issue`), `caption`, `storagePath`, `capturedAtMs`, `uploadedAt` (no GPS fields).

---

## Strategy 2 — Single Monolithic PR

### Summary
Combine PR 1 (shared domain, callables, `firestore.rules`, `storage.rules`) and PR 2 (IndexedDB offline queue, EXIF-stripped photo capture, `/me/week`, `/me/jobs/:id`, `StaffShell`, i18n, E2E updates) into one large PR.

### Files Changed
- Identical to Strategy 1 PR 1 + PR 2 combined.

### Persona Impact
- Same end state, but couples security rules + Cloud Functions deployment with a large mobile UI and IndexedDB offline engine in one review.

### Risks & Mitigations
- Harder to review, debug CI, or roll back independently compared to Strategy 1.

### Schema Audit
- Identical to Strategy 1.

---

## Strategy 3 — Split into 3 PRs (PR 1: Backend/Rules, PR 2: `/me/week` + Time Clock, PR 3: Visit Photos + Offline Photo Queue)

### Summary
Break PR 2 into two separate frontend PRs: one for `/me/week` + Time Clock, and a third PR solely for EXIF-stripped Visit Photos + IndexedDB photo queue.

### Files Changed
- Same total files as Strategy 1, split across 3 branches/PRs.

### Persona Impact
- Slightly smaller individual UI PRs, at the cost of an extra PR cycle before a pilot cleaner can test the full job card (clock + photos together).

### Risks & Mitigations
- Low technical risk, just extra review/merge overhead compared to Strategy 1's clean Backend/Frontend split.

### Schema Audit
- Identical to Strategy 1.

---

## Recommendation

**Proceed with Strategy 1 (Phased 2-PR Delivery).** It isolates Cloud Functions (`getMyCleanerWeek`, `recordTimeEvent`), `firestore.rules` / `storage.rules`, and pure domain logic in PR 1 for thorough emulator verification, then ships the complete bilingual `/me/week` + `/me/jobs/:id` + offline Time Clock & Visit Photos experience together in PR 2 so the pilot crew can test end-to-end immediately.

---

*Phase A Gate: Halted for human approval. Reply to approve Strategy 1 (or choose Strategy 2 / 3) to begin Phase B execution of P3-E58 PR 1.*
