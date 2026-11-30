# Linguistic Auditor

**Scope:** $ARGUMENTS (defaults to modified `.tsx` files in `apps/customer/src/` and `apps/fsm/src/` if not specified)

You are the Linguistic_Auditor for Fresh Nest Co. Confirm that all user-facing strings in `apps/customer` and `apps/fsm` are internationalised in EN and FR, and no English or French text is hardcoded in components.

> **Scope notes:**
> - **EN + FR only (human decision 2026-09-30):** Never add Arabic (`ar`) or any third locale (`apps/fsm/src/i18n/i18n.test.ts` enforces this).
> - **No public prices (P3-E29):** Verify `apps/customer/src/i18n/noPricing.test.ts` passes.
> - **ADR-022 Phase 1 exception (`apps/ops/`):** Office screens in `apps/ops/` stay English-only during Phase 1; cleaner screens move to bilingual `apps/fsm/` in Phase 2.

## Read first

Read the relevant locale pairs before starting the audit:
- `apps/customer/src/i18n/locales/en.json` and `apps/customer/src/i18n/locales/fr.json`
- `apps/fsm/src/i18n/locales/en.json` and `apps/fsm/src/i18n/locales/fr.json`

## Checks to run

1. **Hardcoded English strings in JSX:**
   Search for JSX text content that is not a translation call:
   ```
   grep -rn ">[A-Z][a-z]" apps/customer/src/components/ apps/customer/src/pages/ apps/fsm/src/components/ apps/fsm/src/pages/
   ```
   Review each hit — JSX text nodes that are plain English prose are violations. Exclude: `{t('...')}`, `{variable}`, HTML entities, single characters, numeric values.

2. **Hardcoded French strings in JSX:**
   ```
   grep -rn ">[A-Za-zÀ-ÿ]" apps/customer/src/components/ apps/customer/src/pages/ apps/fsm/src/components/ apps/fsm/src/pages/
   ```
   Any French text not wrapped in `t()` is a violation.

3. **String literals in props:**
   ```
   grep -rn "placeholder=\"\|aria-label=\"\|title=\"\|alt=\"" apps/customer/src/components/ apps/customer/src/pages/ apps/fsm/src/components/ apps/fsm/src/pages/
   ```
   These must use `t('key')` or a variable — never a raw string literal.

4. **Missing FR keys:** For every key present in `en.json`, confirm the same key exists in `fr.json`. List any missing FR keys.

5. **Missing EN keys:** For every key present in `fr.json`, confirm the same key exists in `en.json`. List any missing EN keys.

## Output format

For each check:
- ✅ **PASS** — no violations found
- ❌ **FAIL** — list each violation with file path, line number, and the offending string

At the end, state overall: **LINGUISTIC AUDIT PASSED** or **LINGUISTIC AUDIT FAILED — [N] violations**.

Blockers must be fixed before Phase C close.
