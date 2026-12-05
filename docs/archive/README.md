# Archived Documentation (`docs/archive/`)

This directory holds historical specs, plans, close reports, and superseded planning documents that are no longer needed for active day-to-day work. They remain tracked in git for auditability and historical reference, while keeping the top-level [`docs/`](../) folders focused on living references and active epics.

> [!NOTE]
> - **Accepted ADRs** (`docs/decisions/ADR-*.md`) and **read-only FNC Landing decisions** (`docs/decisions/fnc/`) are never archived; they stay permanently in [`docs/decisions/`](../decisions/).
> - **Excluded from CI link-checking:** `.github/workflows/docs-check.yml` checks active `docs/` and `user-guide/` (including links pointing *into* `docs/archive/`), and skips crawling inside `docs/archive/` to avoid external-URL rot slowing down PRs.

## Layout

| Folder / File | Contents |
| :--- | :--- |
| [`projects/`](projects/) | Closed epic and hotfix specifications (`P3-E1`–`P3-E29`, `P3-E32`–`P3-E36`, `P3-E38`, `P3-E43`, `W0-5`, `HOTFIX-02`, `HOTFIX-10`, and absorbed source draft `P3-E39-source-e-agreement-plan.md`) |
| [`plans/`](plans/) | Completed Phase A 3-strategy plans (`P3-E1`–`P3-E36`, `P3-E38`, `P3-E43`, `HOTFIX-02`, `HOTFIX-10`, `ADR-014-ci`, `F5-e2e-repair`, `PERSONAS-v4-merge`) |
| [`reports/`](reports/) | Closed Phase 1–3 & hotfix close reports, June 2026 consolidated summary ([`historical-close-reports-summary.md`](reports/historical-close-reports-summary.md)), superseded Master Plans v3/v4 & staff personas draft, and completed UX/research reviews |
| [`image-assets-inventory.md`](image-assets-inventory.md) | Pre-monorepo (June 2026) asset inventory superseded by per-app `apps/*/public` and `src/assets` layouts |

## Archiving Policy

An epic's spec (`projects/`), plan (`plans/`), and close report (`reports/`) are eligible to move here once:
1. All code, rules, and follow-up PRs for the epic are merged and closed;
2. No open human/operator steps in [`docs/HANDOFF.md`](../HANDOFF.md) still reference them; and
3. No Accepted ADR in [`docs/decisions/`](../decisions/) links directly to them (for example, [`docs/reports/P3-E43-close-2026-12-01.md`](../reports/P3-E43-close-2026-12-01.md) stays in `docs/reports/` because Accepted `ADR-024` links to it).
