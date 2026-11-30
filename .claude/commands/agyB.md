# AGY Phase B — Execution

**Epic:** $ARGUMENTS

You are entering Phase B of the AGY 3-Phase Gate. A strategy has been approved by the human.

## Pre-flight checks (before writing any code)

1. Confirm the approved strategy is recorded in `docs/plans/$ARGUMENTS_PLAN.md`.
2. Re-read `docs/firestore-schema.md` — you may only use fields that exist there.
3. Re-read `docs/design-system.md` — you may only use documented token names and classes.
4. Re-read `docs/COMPLIANCE.md` — flag any PII handling or consent requirements.

## Execution rules

- All UI strings in `apps/customer` and `apps/fsm` must use `t()` — never hardcode English or French text in components (ADR-022 Phase 1 exception: `apps/ops` office screens stay English-only).
- All Tailwind classes in `apps/customer` and `apps/fsm` must use design-system tokens (`slate-brand`, `slate-dark`, `cream`, etc.), `rounded` (4px), and `font-display` / `font-sub` / `font-body` only (ADR-022 exception: `apps/ops` keeps Tailwind v4 + FNC 0023 CSS tokens until Phase 3; zero v4 syntax outside `apps/ops`).
- Never invent Firestore fields. Never hardcode client database IDs outside app `firebase.ts` entrypoints.
- Minimum 16px text and 48px touch targets on all interactive elements (P3 Margaret).

## Subagent audits (run after implementation, before Phase C)

Invoke each auditor in sequence:

**Brand_Auditor:** Check `apps/customer` and `apps/fsm` for `rounded-lg`, `rounded-xl`, `rounded-full`, `text-sm`/`text-xs` body copy, inline hex colours, v4 Tailwind imports, and unapproved tokens per `docs/design-system.md`. Respect the ADR-022 scoped exception for `apps/ops`.

**Data_Steward:** Confirm every Firestore field written matches `docs/firestore-schema.md` (including §16 cents/time conventions and §17 `schedule*` collections). List any field that does not exist there as a blocker.

**Linguistic_Auditor:** Search all modified `.tsx` files in `apps/customer` and `apps/fsm` for hardcoded English or French strings not wrapped in `t()`, and verify EN/FR key parity and `noPricing.test.ts`.

## Build gate

Run builds, lints, and tests for all touched areas:
- Customer / FSM / shared: `npm run build && npm run lint && npm run test:customer && npm run test:fsm`
- Functions (`functions/`): `npm --prefix functions run build && npm --prefix functions test`
- Ops Hub (`apps/ops/` & `functions-ops/`): `npm run build:ops && npm run lint:ops && npm run test:ops && npm run build:ops:functions && npm run test:ops:functions`

- All pass → proceed to Phase C.
- Any fails → halt, write a failure report, and wait for human guidance.
