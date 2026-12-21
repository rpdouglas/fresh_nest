# P3-E57 Plan — Wave B1a: Cleaner PWA Offline/Auth Hardening & Bilingual Announcements

**Epic:** [`projects/P3-E57.md`](../projects/P3-E57.md) · **Status:** ✅ Executed (Strategy 1 — PR 1 #125 + PR 2)  
**Created:** 2026-12-21 · **Personas:** P11 Brenda, P14 Sylvie, P10 Ahmed, P15 Daniel, P12 Lauren, P16 Ryan  
**Operating Rule:** Camelo stays 100% live and untouched.

---

## Strategy 1 — Phased 2-PR Delivery: PR 1 (PWA Offline/Auth Hardening + Handoff & Announcement Callables + Rules) & PR 2 (Bilingual Office & Cleaner Announcements UI) *(Recommended)*

### Summary
Deliver `P3-E57` in **two focused PRs** (matching `P3-E54` and `P3-E56`):
- **PR 1 (PWA Hardening, Backend Callables & Security Rules):**
  1. **PWA Offline & Session Hardening (`apps/ops`):**
     - Wire `onAuthStateChanged` session restoration in `useEditor.tsx` + `lib/firebase.ts` (zero PII in `localStorage`), offline-safe JWT refresh (never calls `expire()` when offline; refreshes on `online` reconnect), and clear bilingual unprovisioned-account error in `SignInGate.tsx`.
     - Update `apps/ops/src/lib/serviceWorker.ts` to runtime-cache visited same-origin `/assets/*` chunks in a separate `fnc-assets-${version}` cache (cleaned up on activate) while keeping entry-only precache so office chunks are never fetched onto cleaner phones.
  2. **iOS Home Screen Handoff Callables (`functions/src/callable/pwaHandoff.ts`):**
     - `createPwaHandoffCode` (authenticated user → 6-digit single-use 5-min code hashed via SHA-256 in `pwaHandoffCodes/{hash}`).
     - `exchangePwaHandoffCode` (verifies hash, TTL, single-use → returns Firebase `customToken` for `signInWithCustomToken`).
     - Wire iOS handoff UI in `SignInGate.tsx` ("Have a 6-digit handoff code?") & `StaffShell.tsx` ("Open on iPhone Home Screen" code generator).
  3. **Announcements Domain & Callables (`packages/shared/src/domain/announcements.ts`, `functions/src/callable/announcements.ts`):**
     - Pure types, audience matcher (`matchesAnnouncementAudience`), expiry filter, and localized text resolver (`resolveAnnouncementCopy` with EN fallback).
     - Office-only callables `createAnnouncement`, `updateAnnouncement`, `archiveAnnouncement` with Zod validation, `databaseId` routing, `lastChange`, and `auditLog`.
  4. **Security Rules (`firestore.rules`, `firestore.dev.rules`, `apps/customer/test/firestore-rules.test.ts`):**
     - `pwaHandoffCodes/{codeHash}`: `allow read, write: if false;`.
     - `announcements/{id}`: office + staff + contractor read; server-only write (`allow write: if false`).
     - `announcements/{id}/acks/{uid}`: office read all, user read/create own append-only ack (`acknowledgedAt == request.time`), no update/delete.
     - Keep `firestore.dev.rules` byte-for-byte identical (`F15`).
- **PR 2 (Bilingual Office & Cleaner Announcements UI):**
  1. **Office Announcements Page (`/announcements`):** Wired under **Team** in `navRegistry.ts`, `adminRoutes.ts`, `AdminWorkspace.tsx`, and `⌘K`; create/edit/archive EN+FR announcements with priority, audience, expiry, and expandable **"Read by X of Y"** acknowledgement tracker.
  2. **Cleaner `/me/*` Announcements (`StaffShell.tsx` + `apps/ops/src/staff/AnnouncementsPage.tsx`):**
     - Pinned top card for unacknowledged **Important** announcements with 48px **"Got it / Compris"** button.
     - `/me/announcements` bottom-nav tab with unread badge count and chronological feed.
  3. **EN/FR i18n keys (`en.json` & `fr.json`) + unit tests + Phase C close docs.**

### Files Changed

**PR 1 — PWA Hardening, Handoff & Announcements Backend + Rules:**
- `apps/ops/src/lib/firebase.ts`, `apps/ops/src/components/useEditor.tsx`, `apps/ops/src/components/SignInGate.tsx`, `apps/ops/src/components/layout/StaffShell.tsx` — `onAuthStateChanged` restore, offline-safe JWT refresh, iOS 6-digit handoff UI, unprovisioned message.
- `apps/ops/src/lib/serviceWorker.ts` & `serviceWorker.test.ts` — visited `/assets/*` runtime caching + cache cleanup tests.
- `packages/shared/src/domain/announcements.ts` & `announcements.test.ts` *(new)* — pure types, audience matching, expiry check, EN/FR copy fallback (re-exported in `packages/shared/src/index.ts`).
- `functions/src/callable/pwaHandoff.ts` *(new)*, `functions/src/callable/announcements.ts` *(new)*, `functions/src/index.ts` — handoff & announcement callables.
- `functions/test/pwaHandoff.test.ts` *(new)* & `functions/test/announcements.test.ts` *(new)* — unit tests.
- `firestore.rules`, `firestore.dev.rules`, `apps/customer/test/firestore-rules.test.ts` — rules & emulator tests.
- `docs/firestore-schema.md` — document `pwaHandoffCodes`, `announcements`, and `announcements/{id}/acks`.

**PR 2 — Bilingual Office & Cleaner Announcements UI:**
- `apps/ops/src/admin/lib/announcements.ts` *(new)* — callable + Firestore read helpers.
- `apps/ops/src/admin/pages/AdminAnnouncementsPage.tsx` *(new)* & `AdminAnnouncementsPage.test.tsx` *(new)*.
- `apps/ops/src/staff/AnnouncementsPage.tsx` *(new)*, `apps/ops/src/staff/useAnnouncements.ts` *(new)*, `apps/ops/src/staff/AnnouncementsPage.test.tsx` *(new)*, `apps/ops/src/components/layout/StaffShell.tsx`.
- `apps/ops/src/lib/navRegistry.ts`, `navRegistry.test.ts`, `apps/ops/src/admin/adminRoutes.ts`, `apps/ops/src/admin/AdminWorkspace.tsx`.
- `apps/ops/src/i18n/locales/en.json`, `apps/ops/src/i18n/locales/fr.json`.
- `docs/ACTIVE_CYCLE.md`, `docs/projects/P3-E57.md`, `docs/plans/P3-E57_PLAN.md`, `docs/reports/P3-E57-close-YYYY-MM-DD.md`.

### Persona Impact
- **P11 Brenda, P14 Sylvie, P15 Daniel, P7–P13 Staff:** Solves offline logouts, cold-launch chunk errors, and iOS Home Screen magic-link friction; delivers bilingual announcements with 48px acknowledgement buttons.
- **P12 Lauren & P16 Ryan:** One-stop bilingual crew broadcast with verifiable "Read by X of Y" tracking.

### Risks & Mitigations
- **6-digit handoff code brute-force:** Mitigated by 5-minute TTL, single-use invalidation, SHA-256 hashing, and requiring non-guessable random generation (`crypto.randomInt(100000, 1000000)`).
- **SW caching stale assets:** Mitigated by keying runtime cache to build `version` (`fnc-assets-${version}`) and deleting old caches on `activate`.
- **Rules auto-deploy risk (ADR-018):** Isolated in PR 1 with full Firestore emulator rules test coverage.

### Schema Audit
- `pwaHandoffCodes/{codeHash}` (server-only): `uid`, `email`, `claimRole`, `createdAt`, `expiresAt`, `usedAt`.
- `announcements/{id}` (office+staff read, server write): `titleEn`, `bodyEn`, `titleFr`, `bodyFr`, `priority`, `audience`, `expiresAt`, `archivedAt`, `archivedBy`, `createdAt`, `createdBy`, `updatedAt`, `lastChange`.
- `announcements/{id}/acks/{uid}` (office read all, own create only): `uid`, `staffName`, `acknowledgedAt`.

---

## Strategy 2 — Single Monolithic Full-Stack PR

### Summary
Combine all of Strategy 1 (PWA offline/auth hardening, iOS handoff callables, `firestore.rules` / `firestore.dev.rules`, and both office + cleaner Announcements UI) into one PR.

### Files Changed
- Identical to Strategy 1 PR 1 + PR 2 combined.

### Persona Impact
- Same end state, but mixes security-rules auto-deploy (ADR-018) with service-worker changes and two new UI surfaces in a single large PR.

### Risks & Mitigations
- Higher review & rollback complexity compared to Strategy 1.

### Schema Audit
- Identical to Strategy 1.

---

## Strategy 3 — PWA Offline/Auth Hardening Only (Defer Bilingual Announcements to `P3-E58`)

### Summary
Ship only the 3 PWA offline/auth fixes + iOS handoff code in `P3-E57`, pushing Announcements into `P3-E58` (Time Clock, Photos, Availability/Time-Off, Notify).

### Files Changed
- Strategy 1 PR 1 minus `announcements` domain/callables/rules, and no PR 2.

### Persona Impact
- **P12 Lauren & P11 Brenda:** Delays crew-wide bilingual announcements and bloats `P3-E58`, which is already the largest Wave B1 epic.

### Risks & Mitigations
- Overloads `P3-E58` without meaningfully reducing total work.

### Schema Audit
- Adds only `pwaHandoffCodes/{codeHash}` in `P3-E57`.

---

## Recommendation

**Proceed with Strategy 1 (Phased 2-PR Delivery).** It isolates security rules (`firestore.rules` / `firestore.dev.rules`), service-worker/auth hardening, and backend callables in PR 1 for clean review and emulator verification, then lands the bilingual Office & Cleaner Announcements UI cleanly in PR 2.

---

*Phase A Gate: Halted for human approval. Reply to approve Strategy 1 (or choose Strategy 2 / 3) to begin Phase B execution of P3-E57 PR 1.*
