# ADR-023 — Adopt `lucide-react` for UI Icons in `apps/customer` and `apps/fsm`

**Status:** Accepted (2026-11-30 — approved by owner alongside P3-E43 Strategy 2)
**Date:** 2026-11-30
**Deciders:** Owner

## Context
`apps/customer` and `apps/fsm` currently have no icon library installed (`package.json` / `apps/customer/package.json`). Existing admin and staff screens rely on a mix of inline hand-coded `<svg>` paths and emoji characters (`📋`, `🕘`, `↗`, `✕`), which are inconsistent in stroke weight, contrast, alignment, and screen-reader semantics.

`P3-E43` (Admin Portal Modernization) introduces a grouped left sidebar (14+ navigation items, collapsing to icon-only on `768px–1023px` tablets), a 5-item phone bottom navigation bar, an action-oriented Home screen, and a `Ctrl/⌘-K` command palette. Separately, `apps/fsm` serves **P10 Ahmed** (ESL accessibility via an icon-first UI, `PERSONAS.md` v4.4).

Per `CLAUDE.md`, adding any dependency to the primary Fresh Nest stack requires an ADR.

## Decision
1. Add **`lucide-react`** as a shared dependency in the root workspace (`package.json`), available to `apps/customer` and `apps/fsm` (and `packages/shared` if needed).
2. All decorative icons must carry `aria-hidden="true"`, and icon-only interactive buttons must carry bilingual `aria-label={t('...')}` attributes with `min-h-[48px] min-w-[48px]` touch targets (P3 Margaret).
3. Do **not** add `cmdk`, `@radix-ui/*`, or `@tanstack/react-table` at this time; dialogs, slide-over drawers, and the `P3-E43` command palette stay on existing React 19 + Tailwind v3 + `AdminDialog`/`useDialogBehavior` primitives.
4. `apps/ops` stays isolated outside root workspaces per ADR-022 and is unaffected by this ADR.

## Rationale
- `lucide-react` is MIT-licensed, tree-shakeable (Vite bundles only imported icons, ~0.5–1 KB per icon), ships native TypeScript types, supports React 19, and requires zero CSS framework changes (works cleanly with Tailwind v3 `w-5 h-5 text-slate-brand` classes).
- A single consistent icon set improves scannability for P12 Lauren and P16 Ryan in the Admin Portal and provides an immediate foundation for P10 Ahmed's icon-first UX in `apps/fsm`.

## Consequences
**Positive:** Consistent 24px vector iconography across desktop sidebar, tablet icon-rail, phone bottom bar, and status badges; negligible bundle overhead via ES-module tree-shaking; removes brittle emoji icons from navigation and action controls.
**Negative:** One additional npm dependency to keep patched via Dependabot (already covered by root `/` in `.github/dependabot.yml`).
**Neutral:** Existing hand-written inline SVGs (brand logo, custom illustrations) remain untouched and can be migrated incrementally only where useful.

## Alternatives Considered
- **Hand-coded inline SVGs (zero dependencies):** Rejected — maintaining 25+ custom SVG paths across sidebar, bottom bar, Home cards, and FSM icon-first screens adds boilerplate and visual inconsistency for negligible bundle savings.
- **`@heroicons/react`:** Viable, but smaller icon vocabulary for operations/field-service concepts (Kanban, FileSignature, CalendarRange, ListChecks, ShieldCheck) than Lucide.
- **Full headless UI stack (`lucide-react` + `cmdk` + Radix UI + TanStack Table):** Rejected for now — adds 5+ packages and React 19 / Tailwind v3 integration overhead when `AdminDialog` + `useDialogBehavior` already handle focus trapping, Escape, and scroll lock cleanly.
