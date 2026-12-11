# P3-E52 Plan — Desktop Navigation Redesign (Option B: Lifecycle 3-Zone Sidebar)

**Epic:** [`projects/P3-E52.md`](../projects/P3-E52.md) · **Status:** ✅ Approved & Executed (Strategy 1, 2026-12-11)

> **4 Quick Defaults Used in Strategy 1 (adjustable before approval):**
> 1. **Desktop row height:** `lg:min-h-[40px]` on `>=1024px` mouse/keyboard desktop (~720px sidebar — zero scroll on 1440×900 laptops) while keeping strict `min-h-[48px]` on `<1024px` touch viewports and `text-base` (16px) everywhere. *(See Strategy 3 if you prefer strict `min-h-[48px]` on desktop.)*
> 2. **`Capacity` & `Checklists`:** `Capacity` lives cleanly as Tab 2 under `Schedule` (ending the split-brain); `Checklists` moves into `More · Site & Admin`.
> 3. **`Billing` default tab:** Keeps `/billing` → `Client time` (`clienthours`, 1 click to `To invoice` switch) to avoid breaking existing bookmarks/E2E expectations — easy 1-line flip to `invoicing` if preferred.
> 4. **French Agreements label:** Standardized on `"Ententes"` across sidebar, `⌘K`, and `/today`.

---

## Strategy 1 — Full Option B in One Cohesive Shell Upgrade (`navRegistry.ts` + 3-Zone Sidebar + Popovers + Cache-Fed Ops Badges + `⌘K` & `HubTabs` Polish) *(Recommended)*

### Summary
Build a single typed navigation registry (`apps/ops/src/lib/navRegistry.ts`) and upgrade the desktop shell in one cohesive, well-tested pass:
1. **3-Zone `OfficeNav.tsx` (`w-[264px]` expanded / `w-[68px]` collapsed):**
   - **Zone 1:** Single-row header (`[FN] Fresh Nest Ops` + `[<]` collapse persisted in `localStorage` + `[` keyboard shortcut) and docked **`Quick jump ⌘K`** + **`+ New ▾`** click/Enter popover (`New Booking`, `New Agreement`, `Register Staff`, `Log Absence`).
   - **Zone 2:** 10-item flat lifecycle core (`Today`, `Live board` · `Leads`, `Bookings`, `Agreements` · `Schedule`, `Hours & pay`, `Billing` · `Staff`, `Attendance`), using `lg:min-h-[40px]` on desktop (`text-base` 16px) and strict `min-h-[48px]` on `<1024px` mobile.
   - **Zone 3:** **`More · Site & Admin`** click/Enter popover (portaled to `document.body` / `fixed` positioned so never clipped by `<nav>`), holding `Reviews` (with live badge rolled up when closed), `Client feedback`, `Gallery`, `Reports`, `Checklists`, `Settings`, `Team & Roles` (Owner-only), `Audit Log`, plus a compact single-row footer (`Guide` + `EN | FR`).
2. **Accessible Collapsed Rail:** Shows only the primary lifecycle icons + `⌘K`, `+ New`, `More`, and compact footer, with portaled instant tooltips on both hover and keyboard focus.
3. **Zero-Fetch Ops Badges:** Publish `paper.waiting` and `paper.toInvoiceDays` from `DashboardView` to a cache-only TanStack Query key (`OPS_NAV_BADGES_QUERY_KEY`) read by `OfficeNav` — zero extra Camelo or Firestore requests.
4. **Upgraded `OfficeCommandPalette.tsx` (`⌘K`):** Driven by `navRegistry.ts`, adds **Recent 5 destinations** (`localStorage`) in zero-state, `NFD` accent-insensitive French & multi-token search, `scrollIntoView({ block: 'nearest' })` on arrow keys, and `myweek`.
5. **Shell & A11y Polish:** Upgrade `HubTabs.tsx` (`min-h-[48px]`, `rounded`, `text-base`), add Skip-to-Content link in `App.tsx`, remove stale `"Admin Portal ↗"` in `AccountMenu.tsx`, show localized `Print` in `AppHeader.tsx` only on printable report views, fix mobile `isCapacityActive`, and align French labels (`"Personnel"`, `"Ententes"`).

### Files Changed

**New Navigation Registry & Popover/Tooltip Primitives (`apps/ops/src/`):**
- `apps/ops/src/lib/navRegistry.ts` *(new)* — Single source of truth for primary lifecycle groups, `More · Site & Admin` items, `+ New` quick-create actions, `⌘K` entries, `isOwner` filtering, and accent-insensitive token matching helper (`normalizeSearchText`).
- `apps/ops/src/lib/navRegistry.test.ts` *(new)* — Unit tests for Owner vs Manager visibility (`Team & Roles`), active-route matching (including `Capacity` and `More` children), and French diacritic-insensitive search (`"equipe"` → `"Équipe et rôles"`).
- `apps/ops/src/lib/opsNavBadges.ts` *(new)* — Cache-only TanStack Query key (`OPS_NAV_BADGES_QUERY_KEY`) and hook `useOpsNavBadges()` for `{ unapprovedTimesheets: number; uninvoicedDays: number }` (zero network fetches).
- `apps/ops/src/components/layout/NavPopover.tsx` *(new)* — Lightweight accessible click/Enter popover + portaled instant hover/focus rail tooltip (handles `Esc`, outside click, viewport positioning, and focus restoration to trigger).

**Shell & Layout Components (`apps/ops/src/components/`):**
- `apps/ops/src/components/layout/OfficeNav.tsx` — Refactor desktop sidebar & collapsed rail to the 3-zone Option B architecture using `navRegistry.ts`, `NavPopover`, `useOpsNavBadges()`, `localStorage` collapse persistence + `[` shortcut, and fix mobile `isCapacityActive` in `isMobileMenuRouteActive`.
- `apps/ops/src/components/layout/OfficeCommandPalette.tsx` — Consume `navRegistry.ts`, add `localStorage` Recent 5 destinations on empty query, `normalizeSearchText` multi-token matching, `scrollIntoView` on arrow navigation, and `myweek`.
- `apps/ops/src/components/HubTabs.tsx` — Upgrade primary tabs and secondary segmented switch to Fresh Nest brand tokens (`min-h-[48px]`, `rounded` 4px, `text-base` 16px).
- `apps/ops/src/components/AppHeader.tsx` — Restrict `Print` button to printable report views (via `printable?: boolean`), localize its label via `t()`, and remove unused `mobileMenuButton` prop.
- `apps/ops/src/components/AccountMenu.tsx` — Remove stale external `"Admin Portal ↗"` link (`https://www.freshnestco.ca/admin`).
- `apps/ops/src/components/DashboardView.tsx` — Write `paper.waiting` and `paper.toInvoiceDays` into `queryClient.setQueryData(OPS_NAV_BADGES_QUERY_KEY, ...)` whenever paperwork computes (zero extra fetches).
- `apps/ops/src/App.tsx` — Add Skip-to-Content link targeting `<main id="main-content">`, persist `sidebarCollapsed` in `localStorage` with `[` shortcut, pass quick-create handlers (`onNewBooking`, `onNewAgreement`, `onRegisterStaff`, `onLogAbsence`) into `OfficeNav`, remove duplicate desktop `Quick jump` button from `AppHeader`, and pass `printable` only for report views.

**Locales (`apps/ops/src/i18n/locales/`):**
- `apps/ops/src/i18n/locales/en.json` & `apps/ops/src/i18n/locales/fr.json` — Add keys for `More · Site & Admin`, `+ New`, `Recent`, `Print`, shorten FR `"Personnel et sous-traitants"` → `"Personnel"`, standardize Agreements to `"Ententes"`.

**Tests (`apps/ops/`):**
- `apps/ops/src/components/layout/OfficeNav.test.tsx` — Update & expand for 3-zone layout, `+ New` and `More · Site & Admin` popovers (`Esc`/focus return), collapsed rail persistence + `[` shortcut + focus tooltips, Owner-only `Team & Roles` gating, and mobile `isCapacityActive`.
- `apps/ops/src/components/layout/OfficeCommandPalette.test.tsx` — Add tests for Recent 5 views, accent-insensitive French search (`"equipe"`), multi-token search, and `myweek`.
- `apps/ops/e2e/tests/helpers.ts` & affected E2E specs (`apps/ops/e2e/tests/`) — Update sidebar helper selectors where `Capacity`, `Feedback`, `Checklists`, or `More` moved into `More · Site & Admin` or `Schedule` tabs; verify full `npm run test:ops:e2e`.

**Docs (Phase C close):**
- `docs/ACTIVE_CYCLE.md`, `docs/reports/P3-E52-close-YYYY-MM-DD.md`.

### Persona Impact
- **P12 Lauren Arsenault:** Zero-scroll desktop sidebar on 1440×900 laptops, 1-click `+ New` and `⌘K` from any screen, live `Hours & pay` / `Billing` badges without extra Camelo latency, and clean `Schedule` → `Capacity` navigation.
- **P16 Ryan:** Full parity with strict Owner-only `Team & Roles` isolation across `More` popover, mobile sheet, and `⌘K`.
- **P3 Margaret:** `≥16px` labels everywhere, `48px` targets on `<1024px` touch and `HubTabs`, WCAG AA contrast, click/Enter popovers (no hover traps), focus tooltips, and Skip-to-Content link.

### Risks & Mitigations
- **Playwright E2E selector updates:** E2E helpers (`apps/ops/e2e/tests/helpers.ts`) click desktop nav buttons by name; moving `Feedback`/`Reviews`/`Settings`/`Audit` into `More · Site & Admin` requires updating `NAV` in `helpers.ts` so every E2E spec stays green.
- **Popover / tooltip z-index & clipping:** Portaling `NavPopover` and rail tooltips to `document.body` (with `fixed` coordinates derived from `getBoundingClientRect()`) completely eliminates `<nav overflow-y-auto>` clipping.
- **Keyboard shortcut `[` colliding with text input:** Guarded by checking `isEditableTarget(e.target)` (`input`, `textarea`, `select`, `contentEditable`) and `!e.metaKey && !e.ctrlKey && !e.altKey`.

### Schema Audit
- **Zero Firestore collections, zero Firestore fields, zero `firestore.rules` / `firestore.dev.rules` changes, zero index changes, zero Cloud Functions (`functions/` or `functions-ops/`) changes.**
- Browser `localStorage` stores only non-PII UI preferences (`ops.sidebarCollapsed`, `ops.recentNavIds` — route IDs only, compliant with PIPEDA/Law 25 in `docs/COMPLIANCE.md`).

---

## Strategy 2 — Two-PR Incremental Option B Rollout (PR 1: Sidebar & Shell · PR 2: Badges, `⌘K` Recents & `HubTabs`)

### Summary
Deliver the exact same Option B end state across two smaller PRs:
- **PR 1:** `navRegistry.ts`, 3-zone `OfficeNav.tsx` (`+ New`, `More · Site & Admin`, fixed collapsed rail, `localStorage` + `[` shortcut), Skip-to-Content, `AccountMenu` / `AppHeader` cleanup, FR label fixes, and E2E helper updates.
- **PR 2:** Zero-fetch `useOpsNavBadges()` wiring from `DashboardView`, `OfficeCommandPalette` Recent 5 + accent-insensitive FR search + `scrollIntoView`, and `HubTabs.tsx` 48px/16px/`rounded` upgrade.

### Files Changed
- Identical file list to Strategy 1, split across 2 sequential PRs.

### Persona Impact
- Same final UX for P12 Lauren, P16 Ryan, and P3 Margaret; slightly slower time-to-value because Operations badges, `⌘K` French search fix, and `HubTabs` a11y upgrade wait for PR 2.

### Risks & Mitigations
- **Intermediate inconsistency:** Between PR 1 and PR 2, `OfficeCommandPalette` still uses its old registry and `.slice(0, 5)` zero-state while `OfficeNav` uses `navRegistry.ts`.

### Schema Audit
- Zero Firestore schema, rules, or backend changes (same as Strategy 1).

---

## Strategy 3 — Strict-48px Desktop Option B (Preserve 48px Desktop Rows, Defer `HubTabs` Restyle)

### Summary
Implement Option B's 3-zone sidebar, `More · Site & Admin` popover, global `+ New` / `⌘K`, collapsed rail fix, and `navRegistry.ts`, but keep `min-h-[48px]` on every desktop sidebar row (~894px total height: zero scroll on 1080p monitors, ~100px scroll on 1440×900 laptops) and leave `HubTabs.tsx` untouched for a separate styling pass.

### Files Changed
- Same as Strategy 1 **minus** `apps/ops/src/components/HubTabs.tsx`.

### Persona Impact
- **P12 & P16:** Solves the collapsed rail, `+ New`, and `More` clutter, but 1440×900 laptop users still have ~100px of sidebar scroll, and `HubTabs` continues to violate the `48px`/`16px`/`rounded` brand contract.
- **P3 Margaret:** Keeps `48px` rows even on desktop mouse/keyboard viewports, at the cost of leaving `HubTabs` at `36px`/`44px`.

### Risks & Mitigations
- Leaves known `HubTabs` design-system drift unaddressed; easy to toggle desktop row height (`min-h-[48px]` vs `lg:min-h-[40px]`) in Strategy 1 without dropping `HubTabs`.

### Schema Audit
- Zero Firestore schema, rules, or backend changes (same as Strategy 1).

---

## Recommendation

**Strategy 1** is recommended:
1. Delivers the complete, cohesive Option B experience in one atomic pass with a single `navRegistry.ts` (avoiding temporary dual-registry drift between PRs).
2. Achieves zero sidebar scrolling on 1440×900 laptops (`lg:min-h-[40px]` on desktop while preserving strict `min-h-[48px]` on `<1024px` touch and `16px` text everywhere) AND brings `HubTabs.tsx` into full Fresh Nest / P3 Margaret compliance.
3. Zero backend, Firestore schema, or security rules risk — pure frontend shell + tests in `apps/ops`.
