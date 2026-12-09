# P3-E49 Plan — Upcoming Week Capacity Report

**Epic:** [`projects/P3-E49.md`](../projects/P3-E49.md) · **Status:** ✅ Approved & Executed (Strategy 1, 2026-12-09)

---

## Strategy 1 — Shared Pure Capacity Engine (`packages/shared` + `functions-ops/src/shared`) + `scheduleSettings/capacity` + Bilingual `CapacityView` *(Recommended)*

### Summary
Build a pure, zero-dependency capacity & team-lane engine in `packages/shared/src/domain/capacity.ts` (synced into `functions-ops/src/shared/capacity.ts` with an automated byte-for-byte parity test, following P3-E48's `autoApprove.ts` pattern), persist Mon–Sat team targets, start window (`08:00`–`15:00`), and travel buffer (`15 min`) in existing server-only `scheduleSettings/capacity` via `POST /api/settings`, and add a lazy-loaded, 100% bilingual EN/FR `CapacityView` under **Schedule → Capacity** (`/schedule?view=capacity`) that reuses the existing `POST /api/shifts` (`weekQuery`) and `POST /api/settings` (`settingsQuery`) TanStack Query caches.

- **Zero new Camelo GraphQL calls:** `POST /api/shifts` already returns all shifts for a Monday–Sunday week (both published and unpublished) with `withPartners` pre-computed. Switching between **This week** and **Capacity** shares the exact same cached response — zero added Camelo latency or 429 rate-limit risk.
- **Zero Firestore security rules changes & zero `firebase.json` changes:** Reuses existing server-only `scheduleSettings` collection (`allow read, write: if false`) and existing `POST /api/settings` route (`action: 'get'` + `action: 'setCapacity'`, gated by `requireOffice` for both Owner and Manager).
- **Phase 3 FSM reuse:** Keeping the capacity types, normalization/bounds, and lane/slot calculator in `packages/shared/src/domain/capacity.ts` allows native Firestore scheduling in Phase 3 to reuse the exact same math.

### Files Changed

**Shared Pure Domain Engine (`packages/shared/` & `functions-ops/src/shared/`):**
- `packages/shared/src/domain/capacity.ts` *(new)* — Pure, zero-dep types, defaults, validation bounds, and capacity calculator:
  - Types: `CapacityWeekday` (`'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat'`), `CapacitySettings` (`teamsByDay: Record<CapacityWeekday, number>`, `windowStartMinutes: number`, `windowEndMinutes: number`, `bufferMinutes: number`, `updatedAt: number | null`, `updatedBy: string | null`), `CapacityPatch`, `CapacityStateFilter` (`'all' | 'published' | 'unpublished'`), `ShiftPublishStatus` (`'published' | 'unpublished'`), `CapacityVisit`, `CapacityOpenSlot` (`earliestStartMin`, `latestStartMin`, `gapStartMin`, `gapEndMin`, `overDailyLimit`, `overWeeklyLimit`, `projectedDailyMinutes`, `projectedWeeklyMinutes`), `CapacityTeamLane`, `CapacityDay`, `CapacityWeekReport`.
  - Constants & normalizer: `DEFAULT_CAPACITY_SETTINGS` (`mon–fri: 3, sat: 1`, `windowStartMinutes: 480`, `windowEndMinutes: 900`, `bufferMinutes: 15`), `CAPACITY_BOUNDS` (`teams: 0..12`, `windowMinutes: 300..1260`, `bufferMinutes: 0..60`), `normalizeCapacitySettings(raw)`.
  - Pure shift classification helpers:
    - `isExcludedShiftState(state)` (`REJECTED`).
    - `isUnpublishedShiftState(state)` (`DRAFT`, `READY`).
    - `isCleaningCapacityShift(shift)` (matches `Cleaning`, `AirBnB`, `Deep Clean`, or blank position; excludes `On Call` and non-cleaning roles like `Office`, `Confirm`).
  - `buildCapacityWeek({ weekStart, shifts, settings, stateFilter, visitDurationMinutes, dayTeamOverrides, longDayMinutes, overtimeMinutes })`:
    - Merges partner shifts into visits (preserving per-visit publish state: if any underlying shift on a visit is `DRAFT`/`READY` while others are published, marks the visit accordingly; tracks unassigned seat count and solo status).
    - Separates `On Call` shifts into per-day backup lists and checks whether any Sunday cleaning shifts exist.
    - Computes per-cleaner scheduled working minutes (excluding unpaid breaks) per day and across the loaded week so daily (`> 600 min`) and weekly (`> 2640 min`) workload warnings are accurate.
    - Packs each day's visits into non-overlapping team lanes (preferring exact cleaner-pair continuity first, then cleaner-overlap-aware assignment so a cleaner switching partners mid-day never creates phantom simultaneous teams, then placing unassigned visits into available lanes) and pads empty `"Open team"` lanes up to `max(effectiveTeamTarget, activeLanes)`.
    - Computes exact bookable start windows (`[earliestStartMin, latestStartMin]`) for every lane before first visit, between visits, after last visit, and on open teams using `bufferMinutes` and `visitDurationMinutes`, tagging `overDailyLimit` / `overWeeklyLimit` warnings without hiding valid slots.
  - `formatOpenSlotsClipboard(report, opts)` — Pure formatter producing clean EN or FR availability text for copying into client SMS/emails.
- `packages/shared/src/domain/capacity.test.ts` *(new)* — Comprehensive unit tests covering:
  - Published vs. `DRAFT`/`READY` vs. `OPENING`/unassigned vs. `REJECTED` vs. `On Call` vs. `Office` filtering and `stateFilter` toggling.
  - Exact `8:00 AM – 3:00 PM` start-window boundary math with `15 min` buffer and `1.5h` / `2h` / `3h` / `4h` durations (before first visit, between tight/wide gaps, after last visit including `2:45 PM` open vs `2:50 PM` closed, empty open team).
  - Partner-switch mid-day packing (no phantom double-counting), solo visit badging, unassigned visits consuming lanes, and temporary per-day team overrides (`0` teams, fewer teams than active lanes, more teams than active lanes).
  - `> 10h/day` and `> 44h/week` amber warning flags on open slots.
  - Sunday hidden when empty and surfaced when Sunday shifts exist.
  - EN and FR clipboard formatter output.
- `packages/shared/src/index.ts` — Re-export `capacity` types, constants, and functions.
- `functions-ops/src/shared/capacity.ts` *(new, synced copy of `packages/shared/src/domain/capacity.ts`)* + parity assertion in `functions-ops/src/core.test.ts`.

**Backend (`functions-ops/`):**
- `functions-ops/src/stores.ts` — Export `CapacityPatch`, `CapacitySettings`, `DEFAULT_CAPACITY_SETTINGS`, `normalizeCapacitySettings`; extend `SettingsStore` and `MemorySettingsStore` with `getCapacity()` and `setCapacity(patch, by, now?)`.
- `functions-ops/src/firestore.ts` — Add `CAPACITY_DOC = "capacity"` in `FirestoreSettings` implementing `getCapacity()` and `setCapacity(patch, by, now?)` on `scheduleSettings/capacity`.
- `functions-ops/src/routes/settings.ts` — Extend `POST /api/settings`:
  - `action: "get"` returns `{ settings: { grace, autoApprove, autoApproveLastRun, capacity }, officeRole }`.
  - `action: "setCapacity"` (Owner & Manager via `requireOffice`, Zod-validated: integer `teamsByDay.{mon..sat}` `0..12`, `windowStartMinutes` & `windowEndMinutes` `300..1260` with `windowStartMinutes < windowEndMinutes`, `bufferMinutes` `0..60`) saves `scheduleSettings/capacity` and returns updated `settings`.
- `functions-ops/src/core.test.ts` & `functions-ops/src/emulator/firestore.test.ts` — Unit & emulator tests verifying Owner & Manager can read/write `scheduleSettings/capacity`, validation rejects invalid bounds (`start >= end`, negative teams, buffer > 60), cleaner/non-office tokens receive `403`, and `packages/shared` ↔ `functions-ops/src/shared` parity holds.

**Frontend (`apps/ops/`):**
- `apps/ops/src/types.ts` — Add `'capacity'` to `View` union; re-export `CapacitySettings` & `CapacityPatch` from `@freshnest/shared`; add `capacity: CapacitySettings` to `OpsSettings`.
- `apps/ops/src/reports.ts`, `apps/ops/src/lib/hubs.ts`, `apps/ops/src/lib/routes.ts`, `apps/ops/src/lazyReports.ts` — Register `'capacity'` in `REPORTS`, add **Capacity** tab inside the `schedule` hub (`This week` · `Capacity` · `Patterns & routes`), map `VIEW_TO_PATH.capacity = '/schedule'` and add `'capacity'` to `PATH_VIEWS['/schedule']`, and add lazy `CapacityView` loader.
- `apps/ops/src/api.ts` — Extend `fetchSettings()` to normalize `capacity` via `normalizeCapacitySettings`, and add `saveCapacitySettings(patch, token)`.
- `apps/ops/src/components/capacity/CapacityView.tsx` *(new)* — Bilingual EN/FR Capacity report (`ownData` view in `App.tsx`, defaulting to Next week `addDays(mondayOf(today), 7)`):
  - **Header & Week Controls:** 1-click **This week / Next week / +2 weeks** shortcut pills + `WeekBar` + **"Copy open slots"** button (with visual copied confirmation) + collapsible **"Capacity settings"** toggle button.
  - **Controls Bar:** **"Fit a visit"** duration pills (`1.5h` / `2h` / `3h` / `4h`, default `2h`), shift visibility segmented toggle (`All shifts` / `Published only` / `Unpublished only`), and Legend (Solid = Published, Dashed = Unpublished, Orange = Unassigned, Green = Open start window, Amber badge = 10h/day or 44h/wk risk).
  - **Collapsible Capacity Settings Panel:** Editable by Owner & Manager — Mon–Sat daily team inputs (`0..12`), start window time selectors (`08:00`–`15:00`), travel buffer minutes (`0..60`), Save button with optimistic/query-invalidation feedback.
  - **Top KPI Strip:** Total visits (with `X published · Y unpublished`), Open start windows fitting selected duration, Unassigned visits, and Week utilization %.
  - **Mon–Sat Summary Strip:** 6 responsive day cards with availability badge (`Open` / `Tight` / `Full`), open slot summary, click-to-jump to day card, and inline `-` / `+` temporary per-day team override controls (with "Reset overrides" pill when any day is overridden).
  - **Day-by-Day Timeline & Mobile Stacked View:**
    - Desktop/tablet (`>= md`): Horizontal timeline grid scaled `8:00 AM – 5:00 PM` (expanding gracefully if a shift starts earlier or ends later), with the configured `8:00 AM – 3:00 PM` start window shaded/delimited by a clear `3:00 PM` start-cutoff marker, one row per team lane (`Team 1: Name & Name`, `Team 2: Solo · Name`, `Team 3: Open team`, `Unassigned`), rendering booked visit blocks + clickable/scannable Open start window pills (with amber `>10h/day` / `>44h/wk` badges) + compact **On Call backup** strip below each day.
    - Mobile (`< md`): Clean stacked card layout per team lane listing visits (with Published / Unpublished / Unassigned / Solo badges) and Open start windows (`≥ 48px` interactive targets, `≥ 16px` body text, zero horizontal overflow).
    - **Sunday notice:** Hidden when empty; compact collapsible/inline card shown only if Sunday shifts exist.
- `apps/ops/src/App.tsx` — Wire `capacityView = view === 'capacity'` into `ownData`, pass `editor`, `today`, `capacitySettings` (from existing `settingsQuery`), and `onExpired` into `<CapacityView />`, and allow `max-w-[1240px]` full width for `capacityView`.
- `apps/ops/src/components/layout/OfficeNav.tsx` & `apps/ops/src/components/layout/OfficeCommandPalette.tsx` — Add **Capacity** quick link under Operations (desktop sidebar + mobile Menu sheet) and `⌘K` Command Palette entry (both EN & FR).
- `apps/ops/src/i18n/locales/en.json` & `apps/ops/src/i18n/locales/fr.json` — Add complete `ops.capacity.*`, nav, and command palette keys in both English and French (zero hardcoded strings, EN/FR only).
- `apps/ops/src/components/capacity/CapacityView.test.tsx` *(new)*, `apps/ops/src/lib/hubs.test.ts`, `apps/ops/src/lib/routes.test.ts`, `apps/ops/src/components/layout/OfficeNav.test.tsx`, `apps/ops/src/components/layout/OfficeCommandPalette.test.tsx`, and `apps/ops/e2e/tests/capacity.spec.ts` *(new)* — Full unit, component, nav, i18n, and Playwright E2E coverage (including mobile `390px` overflow check and Owner/Manager settings save).

**Docs (Phase C close):**
- `docs/firestore-schema.md` (§17.11 `scheduleSettings/capacity`), `docs/ACTIVE_CYCLE.md`, `docs/reports/P3-E49-close-YYYY-MM-DD.md`, and `user-guide/` update.

### Persona Impact
- **P12 Lauren Arsenault:** Instant visibility into next week's Mon–Sat capacity across both published and unpublished Camelo shifts, with accurate team-lane packing, On Call backup visibility, and 10h/44h workload guardrails.
- **P16 Ryan:** Quotes new leads faster using duration pills, temporary per-day overrides, shared Mon–Sat defaults, and 1-click EN/FR **"Copy open slots"**.
- **P3 / P11 / P14:** Full EN/FR translations, `≥ 16px` body text, `≥ 48px` interactive targets, WCAG AA contrast + non-colour badges/patterns, and mobile-safe stacked cards.

### Risks & Mitigations
- **Camelo rate limits (429):** Reuses existing `POST /api/shifts` (`weekQuery`) and `POST /api/settings` (`settingsQuery`) — zero additional Camelo calls.
- **Re-paired cleaners mid-day:** Lane packing checks per-cleaner time overlaps rather than blindly creating a new team row for every distinct cleaner pair, preventing inflated team counts.
- **Stale / malformed Firestore settings doc:** `normalizeCapacitySettings()` enforces safe defaults and clamps bounds on both server and client.
- **Shared-file drift (`packages/shared` vs `functions-ops/src/shared`):** Automated byte-for-byte parity test in `functions-ops/src/core.test.ts` fails CI immediately if they diverge.
- **Timeline readability on phones (`390px`):** Dedicated stacked card layout below `md` (`768px`) ensures zero horizontal scroll while desktop gets the full visual 8am–5pm timeline.

### Schema Audit
- **Zero new Firestore collections, zero `firestore.rules` / `firestore.dev.rules` changes, zero composite indexes needed.**
- Extends existing server-only §17.11 `scheduleSettings/{settingId}` with one new document:
  - `scheduleSettings/capacity`:
    - `teamsByDay`: `{ mon: number, tue: number, wed: number, thu: number, fri: number, sat: number }` (integers `0..12`, defaults `3, 3, 3, 3, 3, 1`)
    - `windowStartMinutes`: `number` (integer `300..1260`, default `480` = `08:00`)
    - `windowEndMinutes`: `number` (integer `300..1260`, `> windowStartMinutes`, default `900` = `15:00`)
    - `bufferMinutes`: `number` (integer `0..60`, default `15`)
    - `updatedAt`: `number | null` (ms since epoch)
    - `updatedBy`: `string | null` (lowercased actor email)

---

## Strategy 2 — Frontend-Only Capacity Report (`apps/ops` Only, Browser `localStorage` Defaults)

### Summary
Build the entire capacity engine and `CapacityView` strictly inside `apps/ops` (`apps/ops/src/lib/capacity.ts` + `CapacityView.tsx`), reusing `POST /api/shifts` as-is and storing Mon–Sat team counts, start window, and 15-min travel buffer in browser `localStorage` instead of Firestore `scheduleSettings/capacity`.

### Files Changed
- All `apps/ops/` files from Strategy 1 (`CapacityView.tsx`, `hubs.ts`, `routes.ts`, `reports.ts`, `lazyReports.ts`, `App.tsx`, `OfficeNav.tsx`, `OfficeCommandPalette.tsx`, `en.json`/`fr.json`, tests) plus `apps/ops/src/lib/capacity.ts` instead of `packages/shared/src/domain/capacity.ts`.
- **Zero changes** in `packages/shared/` or `functions-ops/`.

### Persona Impact
- **P12 Lauren & P16 Ryan:** Same visual report and fast shipping, **but** saved Mon–Sat team targets do not sync between Lauren and Ryan (or between desktop and iPhone) — if Lauren adjusts Saturday teams from `1` to `2` on her laptop, Ryan still sees `1` on his phone.

### Risks & Mitigations
- **Drift between office users:** Divergent local defaults can cause Ryan to quote a slot Lauren didn't staff (or miss an open team Lauren added).
- **No Phase 3 shared package reuse:** Capacity math would need to be extracted into `packages/shared` later.
- **Smallest deploy footprint:** Frontend-only deploy (`freshnest-ops` Hosting only; zero backend deploy).

### Schema Audit
- **Zero Firestore changes** (`localStorage` stores non-PII numeric team targets/window settings only; compliant with `COMPLIANCE.md` since no client/staff PII is stored locally).

---

## Strategy 3 — Server-Computed `POST /api/capacity` Route in `functions-ops` (Cross-Pay-Period Overtime + Dedicated Endpoint)

### Summary
Add a dedicated `POST /api/capacity` endpoint in `functions-ops` (with a new rewrite in `firebase.json`) that fetches the requested Monday–Sunday week **plus** the overlapping Friday–Thursday pay-period shifts from Camelo, reads `scheduleSettings/capacity`, computes the full team lanes, open slots, and exact pay-period 44h overtime status on the server, and returns the pre-computed report JSON to `apps/ops`.

### Files Changed
- All `packages/shared`, `functions-ops` settings store, and `apps/ops` UI/nav/i18n files from Strategy 1, **plus:**
- `functions-ops/src/routes/capacity.ts` *(new)* — Dedicated route handler fetching 2 weeks of Camelo shifts and computing capacity server-side.
- `functions-ops/src/core.ts` & `firebase.json` — Register `/api/capacity` route and Hosting rewrite.
- `apps/ops/src/api.ts` & `apps/ops/src/lib/queries.ts` — New `capacityQuery` hitting `/api/capacity`.

### Persona Impact
- **P12 Lauren & P16 Ryan:** Gets exact Friday–Thursday pay-period 44h overtime warnings even across a Monday/Friday boundary, at the cost of slower initial loads and extra Camelo API traffic.

### Risks & Mitigations
- **Higher Camelo 429 risk & slower load:** Requires fetching an extra week of shifts on every week change (14 per-day Camelo queries instead of reusing the already-cached 7-day `POST /api/shifts` response).
- **Poorer interactive feel or duplicated logic:** Interactive duration pills (`1.5h`–`4h`), `Published only` toggles, and per-day `-` / `+` team overrides either require a server round-trip per click or still run the pure calculator on the client anyway — making server-side computation redundant.
- **Unnecessary infra surface:** Adds a new API route and `firebase.json` Hosting rewrite when `POST /api/shifts` + `POST /api/settings` already supply every input needed.

### Schema Audit
- Same `scheduleSettings/capacity` document as Strategy 1; zero rules changes; adds one `firebase.json` Hosting rewrite (`/api/capacity`).

---

## Recommendation

**Strategy 1** is recommended:
1. **Shared truth between Lauren & Ryan across devices:** Persisting `scheduleSettings/capacity` in existing server-only `scheduleSettings` via `POST /api/settings` keeps Mon–Sat team targets, start window, and 15-min buffer synchronized for both Owner and Manager on desktop and phone — with zero Firestore rules changes and zero `firebase.json` changes.
2. **Instant, zero-extra-Camelo UX:** Reuses the existing `POST /api/shifts` (`weekQuery`) and `POST /api/settings` (`settingsQuery`) TanStack Query caches, so duration pills, Published/Unpublished toggles, and temporary per-day `-` / `+` team overrides recompute instantaneously in memory with zero Camelo 429 risk.
3. **Clean Phase 3 architecture:** Placing the pure engine in `packages/shared/src/domain/capacity.ts` (synced to `functions-ops/src/shared/capacity.ts` with parity test, matching P3-E48) guarantees reuse when native FSM scheduling replaces Camelo in Phase 3.

---

> **Phase A Gate:** Halting here for human review and approval. Please reply to approve **Strategy 1** (or pick **Strategy 2** / **Strategy 3**, or request adjustments) before any code is written.
