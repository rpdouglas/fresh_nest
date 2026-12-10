# P3-E24 — Implementation Plan (3 Strategies)

**Epic:** [P3-E24 — VitePress Internal Documentation Site](../projects/P3-E24.md)
**ADR:** [ADR-025](../decisions/ADR-025-vitepress-internal-docs-site.md) (Proposed)
**Date:** 2026-12-10
**Status:** 🟡 Phase A — Awaiting Human Approval

---

## Schema & Security Audit (Applies to All Strategies)

- **Firestore Schema (`docs/firestore-schema.md`):** **Zero changes.** No collections, documents, fields, or queries are added or modified.
- **Security Rules (`firestore.rules`, `firestore.dev.rules`, `storage.rules`):** **Zero changes.**
- **Cloud Functions (`functions/`, `functions-ops/`):** **Zero changes.**
- **Compliance (`docs/COMPLIANCE.md`):** `/docs/` is static and `noindex`; zero PII, zero private client rates, zero infra/runbook details (`Firestore Databases`, `Deploying Updates`, `Critical Rules`, `docs/runbooks/*` are explicitly excluded).
- **Tailwind / Stack Boundary (`ADR-024`):** `apps/customer` is untouched (Tailwind v3 preserved). `apps/docs/` uses VitePress's native CSS custom properties mapped to `docs/design-system.md` hex tokens (no Tailwind v3/v4 conflict).
- **Bilingual Guard (`GEMINI.md`):** Strictly EN + FR only (no Arabic). All new UI strings in `apps/ops` (`OfficeNav`, `OfficeCommandPalette`, `StaffShell`, `?` help links) use `t()` in `apps/ops/src/i18n/en.json` and `fr.json`.

---

## Strategy 1 — Isolated `apps/docs/` Workspace + Build-Time Copy into `apps/ops/dist/docs/` *(Recommended)*

Keep `apps/docs/` isolated outside root npm workspaces (with its own `package.json` and `package-lock.json`, matching `functions/`, `functions-ops/`, and `apps/ops/e2e/` per ADR-022). VitePress builds to `apps/docs/.vitepress/dist` with `base: '/docs/'`, and a small Node copy step (wired into `npm run build:ops` or `npm run build:docs` + `deploy-ops.yml` / `firebase-preview.yml`) places the output into `apps/ops/dist/docs/`.

### Files Created / Changed
- **New `apps/docs/` (isolated package):**
  - `apps/docs/package.json` + `apps/docs/package-lock.json` (`vitepress` 1.x)
  - `apps/docs/.vitepress/config.ts` (`base: '/docs/'`, `appearance: false`, built-in `local` search, EN + `/fr/` locales, sidebar matching `ops.freshnestco.ca` domains, `ignoreDeadLinks: false`)
  - `apps/docs/.vitepress/theme/index.ts` & `custom.css` (Fresh Nest light-only brand tokens from `docs/design-system.md`, `16px` body floor, `48px` mobile nav/button tap targets)
  - `apps/docs/docs/index.md` + `apps/docs/docs/fr/index.md`
  - `apps/docs/docs/admin/*.md` (8 focused topic pages split from `user-guide/admin-guide.md`, pruning obsolete `Dispatch Board`/`Pay Rate` & infra sections, fixing `Pipeline tab` → `Leads` and `P3-E47`/`P3-E48`/`P3-E49`/`P3-E50` coverage)
  - `apps/docs/docs/staff/index.md` (EN) + `apps/docs/docs/fr/staff/index.md` (FR)
  - `apps/docs/scripts/copy-to-ops.mjs` (copies `apps/docs/.vitepress/dist` → `apps/ops/dist/docs/`)
- **In-App Wiring (`apps/ops`):**
  - `apps/ops/src/lib/serviceWorker.ts` + `serviceWorker.test.ts` (bypass `/docs` and `/docs/`)
  - `apps/ops/src/components/layout/OfficeNav.tsx` + `OfficeNav.test.tsx` (sidebar **User Guide** link)
  - `apps/ops/src/components/layout/OfficeCommandPalette.tsx` + `OfficeCommandPalette.test.tsx` (`⌘K` doc entries)
  - `apps/ops/src/components/layout/StaffShell.tsx` (role/language-aware **Help / Aide** link → `/docs/staff/` or `/docs/fr/staff/`)
  - Subtle `?` help links (`HelpLink.tsx`) on Timesheets, Capacity, Attendance, Payroll, and Invoicing headers
  - `apps/ops/src/i18n/en.json` & `apps/ops/src/i18n/fr.json` (all new nav/help/aria strings via `t()`)
- **CI, Config & Docs Cleanup:**
  - `package.json` (add `dev:docs`, `build:docs` scripts using `--prefix apps/docs`)
  - `.github/workflows/deploy-ops.yml` & `.github/workflows/firebase-preview.yml` (path filters include `apps/docs/**`; install + build `apps/docs` and copy into `apps/ops/dist/docs/` before hosting deploy)
  - `firebase.json` (verify `freshnest-ops` CSP allows VitePress static scripts/styles cleanly; add `/docs` → `/docs/` redirect if needed)
  - `user-guide/README.md` (pointer to `apps/docs/`), removing superseded `user-guide/admin-guide.md` & `user-guide/staff-guide.md` (keeping `user-guide/booking-guide.md`)

### Persona Impact
- **P12 Lauren & P16 Ryan:** Instant mobile/desktop navigation, local search, and contextual `?` links from complex screens.
- **P11 Brenda & P14 Sylvie:** Native French Staff Guide (`/docs/fr/staff/`) opened automatically when `apps/ops` is in French.
- **P7–P10, P13, P15:** Clean mobile-first Staff guide with 16px text and 48px touch targets.

### Risks & Mitigations
- **Risk:** VitePress inline theme/hydration script could trigger a CSP warning if `freshnest-ops` CSP (`firebase.json:90`) is later enforced (`script-src` currently lacks `'unsafe-inline'`).
  - **Mitigation:** Configure `firebase.json` headers with a scoped `/docs/**` header rule or verify VitePress `appearance: false` emits zero inline scripts during Phase B build inspection.
- **Risk:** Local dev (`npm run dev:ops`) won't automatically serve `/docs/` unless `dev:docs` runs or Vite proxies `/docs/`.
  - **Mitigation:** Document `npm run dev:docs` and add an optional Vite dev proxy `/docs` → `http://localhost:5174` in `apps/ops/vite.config.ts`.

---

## Strategy 2 — Root Workspace `apps/docs/` (Shared `package-lock.json`)

Same VitePress site, content split, and in-app wiring as Strategy 1, except `apps/docs` is added to root `package.json` `"workspaces": ["apps/customer", "apps/ops", "apps/docs", "packages/*"]`.

### Files Created / Changed
- Same as Strategy 1, plus root `package.json` `workspaces` array and root `package-lock.json` (no `apps/docs/package-lock.json`).

### Persona Impact
- Identical to Strategy 1.

### Risks & Mitigations
- **High Risk:** Root workspace currently pins **`vite@^8.3.8`**, whereas VitePress 1.x targets Vite 5/6 (peer dependency conflict / hoisting collision with `apps/customer` Vite 8 + Tailwind v3 and `apps/ops` Vite 8 + Tailwind v4). Could destabilize `npm ci` or break existing builds.
- **Verdict:** Unnecessary risk given ADR-022's proven isolated-package pattern (`apps/ops/e2e`, `functions-ops`).

---

## Strategy 3 — Minimal VitePress Launch (No Contextual `?` Links, Defer Staff FR)

Isolated `apps/docs/` (same build architecture as Strategy 1), but only migrates `admin-guide.md` and `staff-guide.md` in English with a single sidebar link in `OfficeNav` (no `⌘K` entries, no per-page `?` help links, no French Staff Guide).

### Files Created / Changed
- Subset of Strategy 1 (omits `fr/staff/index.md`, `OfficeCommandPalette` entries, `StaffShell` help link, and `HelpLink.tsx`).

### Persona Impact
- Serves P12/P16, but **leaves P11 Brenda and P14 Sylvie without French documentation** and provides weaker discoverability on complex pages (Timesheets, Capacity, Attendance).

### Risks & Mitigations
- Low technical risk, but misses agreed bilingual Staff (`P11`/`P14`) and contextual `?` help requirements from `/grill-me`.

---

## Recommendation

**Approve Strategy 1** (Isolated `apps/docs/` + build-time copy into `apps/ops/dist/docs/` + EN/FR Staff Guide + full `apps/ops` sidebar/`⌘K`/`?` integration) and accept **ADR-025**. It satisfies every agreed requirement with zero Vite 8 / Tailwind hoisting risk and zero DNS/Firebase Console setup.

---

**Phase A Gate:** Halting here. Reply with your preferred strategy (e.g., *"Approve Strategy 1 and accept ADR-025"*) to begin Phase B execution.
