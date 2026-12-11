# P3-E53 Plan — Visit-Hours × Per-Cleaner-Rate Billing Refinement

**Epic:** [`projects/P3-E53.md`](../projects/P3-E53.md) · **Status:** ✅ Approved & Executed (Strategy 1, 2026-12-11)

---

## Strategy 1 — Visit-Average Hours × `(rate × cleaners)` with Crew-Aware Rate Labels (`effectivePriceText`) & `SNAPSHOT_VERSION = 4` *(Recommended)*

### Summary
Restore `Visit.minutes` to the **average of its cleaners' times** (`sum(each) / cleaners.length`) so Client Hours, Invoicing, and QuickBooks all display actual visit hours at the client's home (`2.00 h`), while updating `visitAmount(visitMinutes, price, cleaners)` to bill `billedMinutes(visitMinutes) / 60 × (price.dollars × cleaners)` for hourly visits. Add `effectivePriceText(price, cleaners)` and track uniform crew size (`cleaners: number | null`) on `InvoiceRow` and `InvoiceLine` so Invoicing and CSV/QuickBooks exports clearly show `$75/hr (2 cleaners)`, `$37.50/hr (1 cleaner)`, `$112.50/hr (3 cleaners)`, or `$37.50/cleaner/hr` when a day mixes crew sizes.

- **Zero Firestore schema changes, zero `firestore.rules` changes, zero `functions-ops` API changes.**
- **Historical 2-cleaner invoice continuity:** Standard 2-cleaner visits match historical `scheduleInvoiced` records in both `minutes` (`2.00 h`) and `amount` (`$150.00`), avoiding false "Changed since invoiced" flags on past 2-cleaner rows.

### Files Changed

**Core Billing & Aggregation (`apps/ops/src/lib/`):**
- `apps/ops/src/lib/billing.ts`
  - Update `visitAmount(visitMinutes: number, price: Price, cleaners = 1)` → `price.kind === 'flat' ? price.dollars : (billedMinutes(visitMinutes) / 60) * price.dollars * cleaners`.
  - Keep `HOURLY_RATE = 37.5` and `priceText(p)` (`'$37.50 per cleaner-hour'` / `'$180 a visit'`) for `PricingView`.
  - Add `effectivePriceText(p: Price, cleaners: number | null)`:
    - `flat` → `'$180 a visit'`
    - `hourly` with `cleaners !== null` → `'$75/hr (2 cleaners)'`, `'$37.50/hr (1 cleaner)'`, `'$112.50/hr (3 cleaners)'`
    - `hourly` with `cleaners === null` (mixed crew sizes) → `'$37.50/cleaner/hr'`
- `apps/ops/src/lib/clientHours.ts`
  - Restore `Visit.minutes` to `sum(each) / cleaners.length` (average visit duration).
  - Update `bill(visits, price)` to call `visitAmount(v.minutes, price, v.cleaners.length)`.
  - Update comments documenting visit-average duration × (`rate × cleaners`).
- `apps/ops/src/lib/invoicing.ts`
  - Add `cleaners: number | null` to `InvoiceRow` and `InvoiceLine` (the common `v.cleaners.length` across approved visits on that row/line, or `null` if mixed or empty).
  - Restore `shortVisits` check to `approved.filter((x) => x.minutes < SHORT_FLAT_MINUTES).length` (since `x.minutes` is visit average again).
- `apps/ops/src/lib/accountingCsv.ts`
  - Use `effectivePriceText(r.price, r.cleaners)` in `universalCsv()` and `effectivePriceText(r.price, l.cleaners)` in `quickBooksCsv()`.
- `apps/ops/src/lib/trends.ts`
  - Bump `SNAPSHOT_VERSION` from `3` to `4` so historical trend snapshots refresh with visit-average `approvedMinutes` and visit-rounded billing.

**UI Copy (`apps/ops/src/components/`):**
- `apps/ops/src/components/ClientHoursView.tsx`
  - Restore `VisitBlock` multi-cleaner summary to `average ${about(v.minutes)} (${v.cleaners.length} cleaners)`.
  - Update footer explanation: hours are the average of the cleaners' times at the client, billed at `$37.50 × number of cleaners` per hour (or client's custom rate).
- `apps/ops/src/components/InvoicingView.tsx`
  - Display `effectivePriceText(r.price, r.cleaners)` on each hourly row (when `r.amount > 0`) or custom flat row so Lauren sees `$75/hr (2 cleaners)` / `$37.50/hr (1 cleaner)` directly on the row.
  - Update footer explanation to describe visit hours × (`$37.50` × cleaners).
- `apps/ops/src/components/PricingView.tsx`
  - Update footer explanation to note an hourly price bills each visit's time (rounded to the nearest quarter hour) × the number of cleaners on the visit.

**Unit & E2E Tests:**
- `apps/ops/src/lib/clientHours.test.ts` — Update to visit-average hours × (`$37.50 × cleaners`), verifying 1, 2, 3, and 4 cleaners, 2-cleaner `68 min` rounding (`1.25 h × $75 = $93.75`), custom `$40` rate scaling, and `effectivePriceText()`.
- `apps/ops/src/lib/invoicing.test.ts` — Verify `cleaners` on `InvoiceRow` / `InvoiceLine` (uniform vs mixed crew sizes) and flat-rate stray clock-in detection.
- `apps/ops/src/lib/accountingCsv.test.ts` — Update expected rate strings (`$37.50/hr (1 cleaner)`, `$75/hr (2 cleaners)`, mixed `$37.50/cleaner/hr`).
- `apps/ops/src/lib/trends.test.ts` — Update `approvedMinutes` back to `105` (visit average) while `billed` stays `$131.25` (`1.75 h × $75`).
- `apps/ops/e2e/tests/changes.spec.ts` — Confirm E2E passes cleanly.

**Docs (Phase C close):**
- `docs/ACTIVE_CYCLE.md`, `docs/firestore-schema.md` (§17.4 note), `docs/reports/P3-E53-close-YYYY-MM-DD.md`.

### Persona Impact
- **P12 Lauren Arsenault & P16 Ryan:** Client Hours and Invoicing show intuitive house-visit hours (`2.00 h`) with transparent crew-scaled rates (`$75/hr (2 cleaners)`, `$37.50/hr (1 cleaner)`, `$112.50/hr (3 cleaners)`), and historical 2-cleaner invoiced rows remain unflagged.
- **P3 Margaret:** Zero visual/contrast regressions; `apps/customer` untouched.

### Risks & Mitigations
- **Mixed crew sizes on the same client-day:** Handled cleanly by `cleaners: number | null` falling back to `$37.50/cleaner/hr` while still summing exact per-visit amounts.
- **Stale v3 trend snapshots:** Mitigated by bumping `SNAPSHOT_VERSION` to `4`.

### Schema Audit
- **Zero Firestore collections, fields, rules, or index changes.** Same `scheduleClientRates`, `scheduleInvoiced`, and `scheduleSnapshots` (`v: 4`) shapes.

---

## Strategy 2 — Visit-Average Hours × `(rate × cleaners)` with Static Base-Rate Labels Only

### Summary
Apply the same `visitAmount(visitMinutes, price, cleaners)` formula and visit-average `Visit.minutes`, but omit `cleaners` tracking from `InvoiceRow`/`InvoiceLine` and always display `"$37.50 per cleaner-hour"` on Invoicing and CSVs.

### Files Changed
- Same as Strategy 1 **minus** `effectivePriceText()` and `cleaners` on `InvoiceRow`/`InvoiceLine`.

### Persona Impact
- **P12 & P16:** Causes QuickBooks lines to read `2.00 h at $37.50 per cleaner-hour` = `$150.00`, which does not visibly multiply out (`2 × 37.50 ≠ 150`) and invites bookkeeper/client confusion.

### Risks & Mitigations
- Confusing invoice line descriptions; no meaningful complexity savings over Strategy 1.

### Schema Audit
- Zero Firestore schema or rules changes.

---

## Strategy 3 — Split Invoice Lines by Crew Size per Site

### Summary
Same math as Strategy 1, plus split `InvoiceLine` entries in `invoicing.ts` by `(site, cleaners.length)` so a client-site with both a 2-cleaner morning visit and a 1-cleaner afternoon visit produces two separate QuickBooks lines on the same invoice.

### Files Changed
- Strategy 1 files plus multi-bucket grouping in `invoicing.ts` and updated `accountingCsv.ts` line tests.

### Persona Impact
- **P12 & P16:** Marginally cleaner on the rare mixed-crew same-day site, at the cost of extra invoice lines and more complex `invoicing.ts` grouping logic.

### Risks & Mitigations
- Extra complexity for a rare edge case; Strategy 1 already handles mixed days cleanly with the `$37.50/cleaner/hr` fallback.

### Schema Audit
- Zero Firestore schema or rules changes.

---

## Recommendation

**Strategy 1** is recommended:
1. Matches the exact agreed formula: `visit hours (rounded to 15 min) × ($37.50 × number of cleaners)`.
2. Shows crystal-clear crew-scaled rate labels (`$75/hr (2 cleaners)`, `$37.50/hr (1 cleaner)`, `$112.50/hr (3 cleaners)`) on Invoicing, Universal CSV, and QuickBooks CSV so `Hours × Rate = Amount` always makes immediate sense to clients and the bookkeeper.
3. Restores historical 2-cleaner invoice continuity and requires zero backend or schema changes.
