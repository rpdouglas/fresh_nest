# P3-E51 Plan — Per-Cleaner Hourly Client Billing ($37.50 / cleaner / hr)

**Epic:** [`projects/P3-E51.md`](../projects/P3-E51.md) · **Status:** ✅ Approved & Executed (Strategy 1, 2026-12-11)

---

## Strategy 1 — Unified Per-Cleaner-Hour Model (`HOURLY_RATE = 37.5`, Summed Cleaner-Minutes Everywhere, Retroactive + `SNAPSHOT_VERSION = 3`) *(Recommended)*

### Summary
Update the single source of truth in `apps/ops/src/lib/billing.ts` and `apps/ops/src/lib/clientHours.ts` so a visit's billable time is the **sum of all cleaners' actual minutes** (`sum(each)` instead of `sum(each) / cleaners.length`), billed at **`$37.50` per cleaner-hour** by default (`HOURLY_RATE = 37.5`), rounded to the nearest 15 minutes per visit. All downstream views (`ClientHoursView`, `InvoicingView`, `PricingView`), exports (`clientHoursCsv`, `universalCsv`, `quickBooksCsv`), and dashboard calculations (`dashboard.ts`, `trends.ts`) inherit total cleaner-hours and per-cleaner pricing automatically without duplicating math.

- **Zero Firestore schema changes, zero `firestore.rules` changes, zero `functions-ops` API changes, and zero data migration:** `scheduleClientRates` (`kind: 'hourly' | 'flat'`, `dollars`), `scheduleInvoiced`, and `scheduleSnapshots` keep their exact document shapes.
- **Preserves flat-rate stray clock-in detection:** In `invoicing.ts`, check `x.minutes / x.cleaners.length < SHORT_FLAT_MINUTES` (average cleaner duration `< 15 min`) so a 2-cleaner 10-minute stray clock-in (20 cleaner-minutes total) is still flagged before invoicing.
- **Clean accounting reconciliation:** `Hours × Rate = Amount` holds identically on Client Hours, Invoicing, Universal CSV, and QuickBooks Online CSV (`4.00 h at $37.50 per cleaner-hour = $150.00`).
- **Retroactive trends recalculation:** Bump `SNAPSHOT_VERSION` from `2` to `3` in `apps/ops/src/lib/trends.ts` so historical weekly trend charts recompute cleanly on load.

### Files Changed

**Core Billing & Aggregation (`apps/ops/src/lib/`):**
- `apps/ops/src/lib/billing.ts`
  - Change `HOURLY_RATE` from `75` to `37.5`.
  - Update `priceText(p)` to return `'$37.50 per cleaner-hour'` for `kind: 'hourly'` (dropping `.00` for whole numbers, e.g. `'$40 per cleaner-hour'`) and `'$180 a visit'` for `kind: 'flat'`.
  - Update module header comments to document the `$37.50` per-cleaner-hour rule.
- `apps/ops/src/lib/clientHours.ts`
  - In `visitsOf()`, change `minutes` from `sum(each) / cleaners.length` to `sum(each)` (total cleaner-minutes on the visit).
  - Keep `UNEVEN_MINUTES` (`Math.max(...each) - Math.min(...each) > 15`) and `LONG_ENTRY_MINUTES` (`> 12 h`) checks unchanged.
  - Update comments documenting total cleaner-minutes instead of averaged time.
- `apps/ops/src/lib/invoicing.ts`
  - Update `shortVisits` check for `flat` pricing to `approved.filter((x) => x.minutes / x.cleaners.length < SHORT_FLAT_MINUTES).length` so multi-cleaner stray clock-ins under 15 minutes per cleaner are still flagged.
- `apps/ops/src/lib/trends.ts`
  - Bump `SNAPSHOT_VERSION` from `2` to `3` so stored `scheduleSnapshots` (v2) are recalculated with the new billing formula.

**UI Copy & Labels (`apps/ops/src/components/`):**
- `apps/ops/src/components/ClientHoursView.tsx`
  - In `VisitBlock`, change multi-cleaner summary label from `average ${about(v.minutes)}` to `${about(v.minutes)} total (${v.cleaners.length} cleaners)`.
  - Update footer explanation paragraph: explain that when more than one cleaner attends, hours are the **total of all cleaners' times** (cleaner-hours), billed at `${priceText(DEFAULT_PRICE)}` unless the client has their own rate.
- `apps/ops/src/components/InvoicingView.tsx`
  - Update footer explanation paragraph to use `priceText(DEFAULT_PRICE)` (`$37.50 per cleaner-hour`) and clarify that hourly visits bill total cleaner-hours rounded to the nearest quarter hour.
- `apps/ops/src/components/PricingView.tsx`
  - Update `<select>` option label from `"By the hour"` to `"By the cleaner-hour"`, input label from `"Dollars an hour"` to `"Dollars per cleaner-hour"`, and footer explanation copy to reflect per-cleaner-hour billing.

**Unit & E2E Tests:**
- `apps/ops/src/lib/clientHours.test.ts` — Update multi-cleaner and pricing expectations to summed cleaner-minutes and `$37.50 per cleaner-hour`; add explicit tests for 1, 2, 3, and 4 cleaners plus uneven multi-cleaner visits.
- `apps/ops/src/lib/invoicing.test.ts` — Update hourly totals/rates and add test verifying a 2-cleaner 10-minute flat-rate stray clock-in is still flagged as `shortVisits: 1`.
- `apps/ops/src/lib/accountingCsv.test.ts` — Update expected CSV rate text (`$37.50 per cleaner-hour`), hours, and amounts.
- `apps/ops/src/lib/dashboard.test.ts` & `apps/ops/src/lib/trends.test.ts` — Update expected billed amounts and verify `SNAPSHOT_VERSION` bump triggers `needsSnapshot`.
- `apps/ops/e2e/tests/changes.spec.ts` — Update default price text assertion (`$37.50 per cleaner-hour (default)`).

**Docs (Phase C close):**
- `docs/ACTIVE_CYCLE.md` — Add `P3-E51` row and mark complete.
- `docs/firestore-schema.md` — Update §17.4 (`scheduleClientRates`) description note to clarify `hourly` is per cleaner-hour (no schema shape change).
- `docs/reports/P3-E51-close-YYYY-MM-DD.md` — Phase C close report.

### Persona Impact
- **P12 Lauren Arsenault:** Solo visits drop from `$75/hr` to `$37.50/hr`, 3- and 4-cleaner visits bill accurately (`$112.50/hr` and `$150/hr`), QuickBooks/CSV exports reconcile `Hours × Rate = Amount`, and already-invoiced rows preserve their original snapshot while flagging changes.
- **P16 Ryan:** Clear, unambiguous labels on Pricing, Client Hours, and Invoicing with zero workflow friction.
- **P3 Margaret:** Preserves existing `apps/ops` Tailwind v4 light-only Fresh Nest tokens and `≥16px` body text floor.

### Risks & Mitigations
- **Past invoiced rows flagging as "Changed since invoiced":** Expected and desired per owner decision (retroactive recalculation). Existing `scheduleInvoiced` records preserve the original `minutes` and `amount` that were actually billed, so nothing is silently overwritten.
- **Multi-cleaner stray clock-in on flat-rate clients:** Mitigated by checking `x.minutes / x.cleaners.length < SHORT_FLAT_MINUTES` in `invoicing.ts`.
- **Stale dashboard trend charts:** Mitigated by bumping `SNAPSHOT_VERSION` to `3` in `trends.ts`, which forces automatic recalculation of finished periods.
- **No custom hourly rates in production:** Confirmed by owner during `/grill-me` (only `flat` rates are currently set).

### Schema Audit
- **Zero new collections, zero new fields, zero `firestore.rules` / `firestore.dev.rules` changes, zero index changes.**
- `scheduleClientRates` (§17.4): Same shape (`{ from, kind: 'hourly' | 'flat', dollars, setAt, setBy }`); `hourly` semantics updated to per-cleaner-hour.
- `scheduleInvoiced` (§17.3): Same shape (`minutes`, `amount`, `timesheetIds`).
- `scheduleSnapshots` (§17.9): Same shape; `v` increments from `2` to `3`.

---

## Strategy 2 — Split Display Model (Keep Visit-Average Duration on Client Hours, Add Separate `cleanerMinutes` for Billing & Invoicing)

### Summary
Keep `Visit.minutes` as the averaged visit duration (`sum(each) / cleaners.length`) on `ClientHoursView` so the Client Hours grid continues to show "how long the crew was at the house" (e.g., `2.00 h`), while adding a second field `Visit.cleanerMinutes = sum(each)` used exclusively by `billing.ts`, `invoicing.ts`, and `accountingCsv.ts`.

### Files Changed
- Same core files as Strategy 1, plus `Visit`, `HoursCell`, `SiteRow`, and `ClientHours` interfaces gain parallel `cleanerMinutes` / `approvedCleanerMinutes` fields to feed Invoicing and CSVs while Client Hours displays averaged clock-time.

### Persona Impact
- **P12 & P16:** Creates a mismatch between **Client Hours** (`2.00 h` → `$150.00`, where `2.00 × $37.50 ≠ $150.00`) and **Invoicing / QuickBooks** (`4.00 h` → `$150.00`), violating Lauren's need for fast, unambiguous figures and contradicting the `/grill-me` decision to show total cleaner-hours everywhere.

### Risks & Mitigations
- **Dual time-basis bugs:** Every downstream consumer (Client Hours CSV, Invoicing, Trends `approvedMinutes`) must carefully pick between `minutes` and `cleanerMinutes`, increasing maintenance risk.

### Schema Audit
- Zero Firestore schema or rules changes (same as Strategy 1).

---

## Strategy 3 — Dual Hourly Kinds (`per_cleaner_hourly` + Legacy `hourly`) with Effective-Date Cutoff

### Summary
Add a third pricing kind `'per_cleaner_hourly'` to `functions-ops/src/routes/client-rates.ts`, `functions-ops/src/stores.ts`, and `apps/ops/src/lib/billing.ts`, and introduce a hardcoded cutoff date (e.g. `2026-12-11`) in `billing.ts` so visits before the cutoff remain on `$75/visit-hr` (averaged) while visits on/after the cutoff default to `$37.50/cleaner-hr` (summed).

### Files Changed
- All files in Strategy 1 **plus** `functions-ops/src/routes/client-rates.ts`, `functions-ops/src/stores.ts`, `functions-ops/src/core.test.ts`, `apps/ops/src/types.ts`, and conditional date-branched logic in `apps/ops/src/lib/clientHours.ts` and `billing.ts`.

### Persona Impact
- **P12 & P16:** Adds a third dropdown option in `PricingView` that isn't needed (all hourly clients are per-cleaner-hour) and leaves historical weeks on the old `$75/visit-hr` math instead of recalculating them retroactively as requested.

### Risks & Mitigations
- **Unnecessary backend & schema complexity:** Expands `RateRule.kind` union and requires deploying `functions-ops` even though no legacy custom hourly rates exist in production.
- **Confusing pre-/post-cutoff split:** Two different definitions of "hours" in the same Client Hours / Trends report depending on the date.

### Schema Audit
- Expands `scheduleClientRates.rules[].kind` (§17.4) from `'hourly' | 'flat'` to `'hourly' | 'per_cleaner_hourly' | 'flat'` (no `firestore.rules` changes, as `scheduleClientRates` is server-only).

---

## Recommendation

**Strategy 1** is recommended:
1. Matches every decision agreed in `/grill-me`: `$37.50` per cleaner-hour default, summed cleaner-minutes rounded to the nearest 15 min, custom `hourly` per cleaner-hour + `flat` per visit, total cleaner-hours everywhere, and retroactive recalculation (`SNAPSHOT_VERSION = 3`).
2. Minimal, clean blast radius — pure frontend calculation + copy + tests in `apps/ops`, with **zero backend/API changes, zero Firestore rules/schema shape changes, and zero data migration**.
3. Guarantees `Hours × Rate = Amount` reconciles identically across Client Hours, Invoicing, Universal CSV, and QuickBooks Online CSV.
