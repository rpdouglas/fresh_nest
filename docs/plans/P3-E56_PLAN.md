# P3-E56 Plan — Master Records & Idempotent Camelo Importer

**Epic:** [`projects/P3-E56.md`](../projects/P3-E56.md) · **Status:** ✅ Approved & Executed (Strategy 1: PR 1 #123 & PR 2, 2026-12-21)  
**Created:** 2026-12-21 · **Personas:** P12 Lauren Arsenault (Owner), P16 Ryan (Manager), P11 Brenda / P7–P15 Staff  
**Operating Rule:** Camelo stays 100% live and read-only (zero mutations to Camelo).

---

## Strategy 1 — Phased 2-PR Delivery: PR 1 (Shared Schemas + Callables + Idempotent Camelo Importer + Rules) & PR 2 (Bilingual Clients/Sites & Staff Pay-Rate Admin UI) *(Recommended)*

### Summary
Deliver `P3-E56` in **two focused, independently verifiable PRs** (matching the proven `P3-E54` pattern):
- **PR 1 (Backend, Shared Domain, Importer & Rules):**
  1. Define pure domain types & helpers in `packages/shared/src/domain/masterRecords.ts` (effective-dated `resolveHourlyRateCents(history, date)`, `resolveBillingRate(history, date)`, client/site/staff Camelo matcher & normalizer, Zod schemas) and extend `packages/shared/src/types/staff.ts`.
  2. Add server callables in `functions/src/callable/masterRecords.ts` (exported in `functions/src/index.ts`):
     - `upsertSiteAccessNote` (Owner/Manager, writes `sites/{siteId}/private/access` + `auditLog` + `lastChange`).
     - `setStaffPayRate` (**Owner-only**, appends/replaces effective-dated integer-cent entry in `staff/{uid}.payRateHistory`, updates `currentHourlyRateCents`, writes atomic `auditLog` + `lastChange`).
     - `linkStaffCameloId` (Owner/Manager, sets `staff/{uid}.cameloEmployeeId` with duplicate-ID conflict check + `auditLog`).
     - `importCameloMasterData` (Owner/Manager, strictly read-only against Camelo `clients` / `jobSites` / `users`; supports `dryRun: true` preview and idempotent `dryRun: false` write via `executeScheduleChange` + `schedulePlaces` geocoding; never clobbers `private/access` or `payRateHistory`).
  3. Update `firestore.rules` & `firestore.dev.rules` (kept byte-for-byte identical per `F15`):
     - `clients/{docId}`, `sites/{docId}`, `sites/{siteId}/private/{docId}`: `allow read: if isOffice(); allow write: if false;`.
     - `staff/{uid}`: lock `payRateHistory` and `currentHourlyRateCents` against direct client writes even for office users (must go through Owner-only `setStaffPayRate`).
  4. Add comprehensive unit tests (`packages/shared`, `functions/test/masterRecords.test.ts`) and Firestore emulator rules tests (`apps/customer/test/firestore-rules.test.ts`).
- **PR 2 (Bilingual `apps/ops` Admin & Staff UI):**
  1. Add bilingual **Clients & Sites** admin page (`/clients`, wired into `navRegistry.ts` & `OfficeCommandPalette`) with search, client/site edit drawer (via `applyScheduleChange`), isolated **Entry & Alarm Codes** editor (`upsertSiteAccessNote`), billing rate history (integer cents), and **"Import from Camelo"** dry-run/confirm modal (`importCameloMasterData`).
  2. Extend **Staff** (`AdminStaffPage` / `StaffTable`) with Camelo link badge/selector, hourly rate display, rate history drawer, and **Owner-only** "Update Pay Rate" form (Managers see read-only view).
  3. Show the cleaner's own current hourly pay rate read-only in bilingual `/me/profile` (`apps/ops/src/staff/ProfilePage.tsx`).
  4. Add EN + FR i18n keys in `apps/ops/src/i18n/en.json` & `fr.json` (`i18n.test.ts` verified) and component unit tests.

### Files Changed

**PR 1 — Data Spine, Importer & Security Rules:**
- `packages/shared/src/types/staff.ts` — add optional `cameloEmployeeId?: string | null`, `payRateHistory?: StaffPayRateEntry[]`, `currentHourlyRateCents?: number | null`.
- `packages/shared/src/domain/masterRecords.ts` & `masterRecords.test.ts` *(new)* — `ClientRecord`, `SiteRecord`, `SitePrivateAccess`, `BillingRateEntry`, `StaffPayRateEntry`, pure `resolveEffectiveRate()`, pure `planCameloMasterImport()` diff/matcher (re-exported in `packages/shared/src/index.ts`, synced to `functions/src/shared/`).
- `functions/src/lib/cameloClient.ts` — add read-only `listCameloJobSites()` & `listCameloUsers()` paginated helpers (zero mutations).
- `functions/src/callable/masterRecords.ts` *(new)* & `functions/src/index.ts` — `upsertSiteAccessNote`, `setStaffPayRate`, `linkStaffCameloId`, `importCameloMasterData`.
- `functions/test/masterRecords.test.ts` *(new)* — unit tests for Owner-only `setStaffPayRate` (`403` for Manager/Staff), `upsertSiteAccessNote`, `linkStaffCameloId`, and idempotent `importCameloMasterData` (dry-run, live run, second-run 0-diff, preserving `private/access` and `payRateHistory`).
- `firestore.rules`, `firestore.dev.rules`, `apps/customer/test/firestore-rules.test.ts` — office-read / server-write rules for `clients`, `sites`, `sites/{id}/private/{docId}`; block direct client writes to `staff.payRateHistory` / `currentHourlyRateCents`; `F15` byte-for-byte parity test stays green.

**PR 2 — Bilingual Admin & Staff UI:**
- `apps/ops/src/admin/pages/AdminClientsPage.tsx` *(new)* & `apps/ops/src/admin/components/clients/` *(new: `ClientsTable.tsx`, `ClientDetailDrawer.tsx`, `SiteAccessForm.tsx`, `CameloImportModal.tsx`, `AdminClientsPage.test.tsx`)*.
- `apps/ops/src/admin/components/StaffTable.tsx` & `PayRateModal.tsx` *(new)* — Camelo link status + Owner-only pay-rate editor / Manager read-only history.
- `apps/ops/src/staff/ProfilePage.tsx` — display cleaner's own current hourly pay rate read-only (EN/FR).
- `apps/ops/src/components/layout/navRegistry.ts`, `apps/ops/src/components/OfficeCommandPalette.tsx`, `apps/ops/src/App.tsx` — wire `/clients` route and `⌘K` entry.
- `apps/ops/src/i18n/en.json`, `apps/ops/src/i18n/fr.json` — full EN/FR keys (verified by `i18n.test.ts`).
- `docs/firestore-schema.md`, `docs/ACTIVE_CYCLE.md`, `docs/reports/P3-E56-close-YYYY-MM-DD.md`.

### Persona Impact
- **P12 Lauren Arsenault (Owner):** Can dry-run and import all Camelo clients, sites, and staff mappings cleanly without touching live Camelo, manage restricted entry/alarm codes safely, and maintain audited, versioned per-person hourly pay rates.
- **P16 Ryan (Manager):** Full access to Clients, Sites, and Camelo mapping; read-only visibility into cleaner pay rates for payroll review without Owner-only rate-editing risk.
- **P11 Brenda & P7–P15 Staff:** See only their own current hourly rate in EN or FR on `/me/profile`; zero disruption to live Camelo app.
- **P3 Margaret:** All new forms/drawers strictly follow `16px` (`text-base`) body floor, `48px` touch targets, and light-only Fresh Nest tokens.

### Risks & Mitigations
- **Duplicate Camelo clients/sites on re-import:** Mitigated by matching on `cameloClientId` / `cameloSiteId` first (falling back to normalized email/name/address) and storing deterministic `idempotencyKey` (`camelo-client:<id>`, `camelo-site:<id>`) via `executeScheduleChange`.
- **Accidental overwrite of manually edited alarm codes or pay rates on re-import:** `importCameloMasterData` explicitly never overwrites `sites/{id}/private/access` or `staff.payRateHistory` (imports Camelo `jobSite.note` only into `generalNotes` on initial create or when `generalNotes` is empty).
- **Rules auto-deploy risk (ADR-018):** Isolating `firestore.rules` in PR 1 keeps the rules diff tiny, focused, and verified by emulator tests before UI lands in PR 2.
- **Retroactive pay-rate drift:** `payRateHistory` is effective-dated (`YYYY-MM-DD`, Toronto time per ADR-020), so past pay periods always resolve the rate active on that date.

### Schema Audit
- **`clients/{clientId}` (§17.15 expanded):** `name`, `email`, `phone`, `language`, `billingEmail`, `payerName`, `cameloClientId`, `legacyClientKey`, `billingRateHistory[]` (integer cents), `active`, `rev`, `createdAt`, `updatedAt`, `deletedAt`, `deletedBy`, `idempotencyKey`, `lastChange`.
- **`sites/{siteId}` (§17.15 expanded):** `clientId`, `name`, `address`, `geoLat`, `geoLong`, `geoSource`, `cameloSiteId`, `generalNotes`, `active`, `rev`, `createdAt`, `updatedAt`, `deletedAt`, `deletedBy`, `idempotencyKey`, `lastChange`.
- **`sites/{siteId}/private/access` (new subcollection):** `doorCode`, `alarmCode`, `lockboxNote`, `keyLocation`, `updatedAt`, `updatedBy`, `lastChange`.
- **`staff/{uid}` (§4 extended):** optional `cameloEmployeeId`, `payRateHistory[]` (`{ effectiveFrom, hourlyRateCents, setAt, setBy, reason }`), `currentHourlyRateCents`.
- **Indexes:** Single-field queries only (`cameloClientId`, `cameloSiteId`, `clientId`, `cameloEmployeeId`) — zero new composite indexes required.

---

## Strategy 2 — Single Monolithic Full-Stack PR (Backend + Rules + Bilingual Admin UI Together)

### Summary
Build all of Strategy 1 (shared domain, callables, Camelo importer, `firestore.rules` / `firestore.dev.rules`, and all bilingual `apps/ops` Clients/Sites + Staff Pay-Rate UI) in a single PR.

### Files Changed
- Identical to Strategy 1 PR 1 + PR 2 combined (~20+ files in one PR).

### Persona Impact
- Same end state as Strategy 1, but mixes security-rules review (`firestore.rules` auto-deploys on merge per ADR-018) with a large new UI feature.

### Risks & Mitigations
- Harder PR review and larger rollback blast radius; cannot test live dry-run Camelo import on `freshnest-dev` until the entire UI is also complete.

### Schema Audit
- Identical to Strategy 1.

---

## Strategy 3 — Backend + Operator CLI Importer Only (Defer Office Clients/Sites & Pay-Rate UI to Wave B2)

### Summary
Ship only the Firestore schemas, rules, server callables, and a Node CLI script (`scripts/ops-migration/import-camelo-master.mjs`) to populate `clients`, `sites`, and `staff.cameloEmployeeId`; defer the office Clients/Sites UI and Staff Pay-Rate UI until Wave B2.

### Files Changed
- Strategy 1 PR 1 files minus `importCameloMasterData` callable (replaced by CLI script), and zero `apps/ops` UI changes.

### Persona Impact
- **P12 Lauren & P16 Ryan:** Cannot view, edit, or audit native clients, site alarm codes, or cleaner pay rates in `ops.freshnestco.ca` during the Wave B1 pilot — creating developer dependency for every new client or raise.

### Risks & Mitigations
- Faster initial merge, but blocks self-serve office operations during Wave B1 and creates UX debt before the pilot.

### Schema Audit
- Identical to Strategy 1.

---

## Recommendation

**Proceed with Strategy 1 (Phased 2-PR Delivery).** It isolates security rules (`firestore.rules` / `firestore.dev.rules`) and the read-only Camelo importer in PR 1 for clean human sign-off (ADR-018), lets you verify a real dry-run Camelo import immediately, and then lands the bilingual Clients/Sites & Staff Pay-Rate UI in PR 2 with zero risk to live Camelo operations.

---

*Phase A Gate: Halted for human approval. Reply to approve Strategy 1 (or choose Strategy 2 / 3) to begin Phase B execution of P3-E56 PR 1.*
