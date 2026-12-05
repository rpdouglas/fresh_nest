# App Structure Review — Customer Site, Admin, FSM & Ops Hub

**Date:** 2026-12-05 · **Status:** Recommendation (not a decision — needs an ADR + Phase A plan before any work)
**Personas served:** P12 Lauren (Owner), P16 Ryan (Manager) — office; P7–P15 cleaners — staff app; P1–P6 — public site
**Question asked:** The repo started as a customer website, then gained Admin, an FSM, and an Operations portal. Should these stay separate or be merged?

---

## 1. What exists today

| App | Users | Location | Stack |
|---|---|---|---|
| Public website + customer portal + agreement signing | Customers | `apps/customer` → www.freshnestco.ca | Main (Tailwind v3) |
| **Admin Portal** (leads, bookings, dispatch, staff, pay rates, settings, audit — 13 pages) | Lauren, Ryan | **Inside `apps/customer`** at `/admin` | Main |
| Staff app (FSM) | Cleaners | `apps/fsm` → freshnest-fsm.web.app | Main |
| **Operations Hub** (payroll, invoicing, client prices, teams, live board, cleaners' "My week") | Lauren, Ryan (+ cleaners for now) | `apps/ops` → ops.freshnestco.ca | Second stack (Tailwind v4, TS 7) — ADR-022 exception |

Plus two Cloud Functions codebases (`functions/`, `functions-ops/`) and `packages/shared`.

## 2. The core problem

The layout follows the order things were built, not who uses them. **The office has two portals.** Lauren and Ryan already move between Admin and Ops via cross-links (`apps/customer/src/components/admin/AdminSectionNav.tsx`), and features overlap: Admin has Dispatch Board, Operations Dashboard, Staff and Pay Rates; Ops has Schedule, Dashboard, Teams and Pricing.

## 3. Recommendation — three apps, one per audience

1. **Public website** (`apps/customer`) — marketing, quote requests, customer portal, `/agreement/:token`. Admin moves out.
2. **One office app** (Admin Portal + Ops Hub merged) — Owner/Manager only, on its own subdomain. `ops.freshnestco.ca` is the natural home, since the Phase 1 cutover is already teaching everyone that address.
3. **Staff app** (`apps/fsm`) — stays separate. ADR-022 already moves cleaners' My week, clock-in and photos from Ops into it.

### Why take Admin out of the public site
- All admin code ships from the public domain; lazy loading delays the download but anyone can still fetch the chunks.
- The public site needs SEO/performance work (pre-render, `F6`); admin needs none of that.
- A website copy change redeploys admin, and vice versa.
- One CSP and one bundle currently serve two very different jobs.

### Why merge Admin and Ops
- Same people (P12, P16), same roles (ADR-017), same sign-in (ADR-022 Strategy 2).
- Overlapping features — two office portals means two places to look and two places to build every new feature.

### Why keep the staff app separate
- Different audience on phones: offline uploads, bilingual EN/FR, icon-first (P10), 48px targets. Folding it into the office app would make both worse.

### What not to do
- **Don't merge everything into one app** — that is the direction that produced the current sprawl.
- **Don't move Admin into `apps/ops`.** That spreads the second stack instead of retiring it. Ops merges into the main stack, never the reverse.

## 4. Suggested sequencing

1. **Now:** finish P3-E41 cutover and the one-pay-period pay gate (HANDOFF H11). No structural changes while payroll runs on the Ops code.
2. **Phase 2:**
   - Cleaner screens move from Ops into `apps/fsm` (already planned).
   - Extract the Admin Portal from `apps/customer` into a new `apps/admin` (same v3 stack — mostly file moves plus one Hosting target; low risk).
3. **Phase 3:** as each Ops report is rewritten onto Fresh Nest data (already planned), rebuild it inside the office app rather than in `apps/ops`. When the last report moves, delete `apps/ops` and `functions-ops`. This also ends the ADR-022 Tailwind v4 exception — one stack, one functions codebase.

## 5. Governance

This partly reverses ADR-005 (admin inside the multi-page customer app) and extends ADR-022, so it requires a **new ADR** and an AGY **Phase A** plan (three strategies) before execution.

## 6. Side finding — repo hygiene

Generated files are committed to git and should be removed and added to `.gitignore`: `coverage/`, `codebase_export.md` (2.6 MB) and its generator `export_codebase.py`, and probably `test-results/` and `tsconfig.app.tsbuildinfo`. **Done 2026-12-05:** removed from git and added to `.gitignore` (history not purged — see `architecture-review-2026-11-30.md` R4).
