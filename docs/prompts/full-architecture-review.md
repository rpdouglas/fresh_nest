# Prompt — Full Architecture & Modernization Review

Paste everything below the line into a fresh Claude Code session at the repo root.

---

You are doing a **read-only, whole-system review** of the Fresh Nest Co. monorepo. Your job is to understand how the system is set up, built, deployed and how data flows through it, then write one report with prioritized, evidence-backed recommendations to make it more modern, effective and efficient.

## Ground rules

- **Read-only.** Do not edit source, config, rules, ADRs, `docs/PERSONAS.md`, `firestore.rules`, `.env*` or any secrets file. The only file you create is the report (path below). Do not commit or push.
- **Read `CLAUDE.md` first, fully.** It is the contract. Recommendations that conflict with an Accepted ADR (e.g. Tailwind v3 in `apps/customer`/`apps/fsm`, ADR-022 ops isolation, ADR-020 money/time conventions) are allowed, but must be labelled **"Requires new ADR"** with the ADR they would supersede. Never recommend adding Arabic/other languages or public pricing — those are human decisions (see CLAUDE.md).
- **Evidence or it didn't happen.** Every finding cites `path:line` (or a command + output excerpt). No generic advice ("consider adding tests") without pointing at the specific gap.
- **Persona rule.** Every recommendation names the persona(s) (P1–P16) or operator role it benefits, or is explicitly marked "engineering health (no direct persona)".
- **Don't open secrets.** Note the existence/handling of credential files (e.g. `*firebase-adminsdk*.json`, `.env*`) and whether they're gitignored, but never print their contents. Check whether tracked files like `codebase_export.md` contain secrets or stale copies of code.
- Verify claims in docs against code — docs may be stale. Where docs and code disagree, that is itself a finding.

## Phase 1 — Orientation (read)

1. `CLAUDE.md`, `README.md`, `GEMINI.md`, `docs/HANDOFF.md`, `docs/ACTIVE_CYCLE.md`
2. `docs/decisions/ADR-*.md` (all) and skim `docs/decisions/fnc/`
3. `docs/firestore-schema.md`, `docs/design-system.md`, `docs/COMPLIANCE.md`, `docs/PERSONAS.md`
4. Latest gap analysis and master plan in `docs/gap-analysis/` and `docs/reports/`
5. Root + every workspace `package.json`, `firebase*.json`, `firestore.indexes.json`, `.github/workflows/*`, `.github/dependabot.yml`, tsconfigs, vite/tailwind/eslint/oxlint configs

Produce a short internal map before going deeper: apps, packages, functions codebases, hosting targets, databases, buckets, CI jobs, and how they connect.

## Phase 2 — Deep review by area

For each area, answer: *How is it done today? What's good? What's risky, duplicated, outdated or slow? What would a modern, lean version look like here?*

1. **Architecture & boundaries** — monorepo layout, workspace vs isolated `apps/ops`/`functions-ops`, what `packages/shared` actually shares vs what's duplicated across `apps/customer`, `apps/fsm`, `apps/ops`, `functions`, `functions-ops` (types, Zod schemas, Firebase init, utils, i18n helpers). Is the ADR-022 Phase 1–3 path on track; what's the cheapest route to removing the ops exception?
2. **Data model & data management** — compare `docs/firestore-schema.md` against every Firestore read/write in code (client + functions). Look for: invented/undocumented fields, denormalization drift, missing indexes or unused ones, unbounded queries, N+1 reads, listeners that never unsubscribe, missing pagination, write fan-out, transactions where needed (money, rate snapshots, audit trail), multi-DB routing (`VITE_FIRESTORE_DB_ID`) correctness, hardcoded DB IDs, legacy `schedule*` dollar shapes vs ADR-020, data retention/lifecycle (photos bucket, PII), backups/export.
3. **Security & compliance** — `firestore.rules`, `firestore.dev.rules`, `storage.rules` vs RBAC claims (ADR-010/011/017, P3-E40 lead-owner), `admins/{email}` allowlist in `functions-ops`, App Check enforcement, callable/HTTP auth checks, input validation, CASL/privacy per `COMPLIANCE.md`, secrets management (ADR-008), CodeQL/security-audit workflows, `npm audit` results per lockfile.
4. **Frontend apps** — routing, code splitting/lazy routes, bundle size (run builds and report per-chunk sizes), TanStack Query usage (query keys, staleTime, cache invalidation, Firebase listener integration), form patterns (RHF + Zod reuse), Framer Motion cost, accessibility for P3 (48px targets, 16px text) and P10 (icon-first), i18n completeness (missing/unused keys, hardcoded strings), PWA/offline behaviour and service worker in `apps/fsm`, image handling (ADR-015).
5. **Backend / Cloud Functions** — function inventory, triggers vs callables vs HTTP, cold starts, regions, memory/timeouts, idempotency of triggers, retries, error handling and logging, email/SMS sending in the client's language, scheduled jobs, external integrations (e.g. Camelo bridge), dependency versions, Node runtime.
6. **Type safety & code quality** — TS strictness per package, `any`/`@ts-ignore`/casts, Zod ↔ TS type alignment, dead code, large files/components, duplicated logic, lint config consistency (ESLint vs oxlint split).
7. **Testing** — unit/integration/rules/E2E coverage per area (use `coverage/` if current), flaky or skipped tests, what critical paths are untested (booking → confirmation, agreement signing, dispatch, payroll/earnings, lead bridge), emulator usage, test speed.
8. **Build, CI/CD & DevEx** — workflow durations and duplication, path filtering (ADR-013/014), caching, preview channels (ADR-004), deploy safety and rollback (ADR-012), manual ops deploy vs auto, dependabot config, local dev setup friction, stray artifacts in the repo root (`tsconfig.app.tsbuildinfo`, `test-results/`, `coverage/`, export scripts).
9. **Performance & cost** — Firestore read/write hot spots, function invocations, Hosting caching headers, image/storage egress, Lighthouse-relevant issues on the public site (P2 mobile speed).
10. **Observability & operations** — logging, error reporting, alerting, uptime/health checks, audit trail (P12), runbooks completeness.
11. **Docs & process** — accuracy of docs vs code, AGY gate overhead vs value, skills/commands in `.claude/`, what could be automated (doc drift checks, schema checks).

## Phase 3 — Run these (record results, don't fix)

```
npm run build && npm run lint && npm run test:customer && npm run test:fsm
npm --prefix functions run build && npm --prefix functions test
npm run build:ops && npm run lint:ops && npm run test:ops && npm run build:ops:functions && npm run test:ops:functions
npm audit --omit=dev            # root, functions, functions-ops, apps/ops
npm outdated                    # same locations
```
Also: count `any`/`@ts-ignore`/`eslint-disable`, list the 20 largest source files, and list bundle chunk sizes from build output. If a command can't run (missing emulator, credentials), say so and move on.

## Phase 4 — Report

Write **`docs/reports/architecture-review-YYYY-MM-DD.md`** (today's date) with:

1. **Executive summary** — 1 page: overall health, top 5 risks, top 5 wins, one-line verdict per area.
2. **System map** — apps, functions, data stores, CI/CD and how data flows between them (a Mermaid diagram is welcome).
3. **Scorecard** — each Phase 2 area rated 1–5 with one-sentence justification.
4. **Findings by area** — each finding: ID (e.g. `DATA-03`), severity (Critical/High/Medium/Low), evidence (`path:line`), impact, persona(s).
5. **Recommendations** — a table sorted by priority with: ID, recommendation, linked finding IDs, impact (H/M/L), effort (S/M/L), persona(s), "Requires new ADR?" (which one), and concrete first step. Group into:
   - **Quick wins** (≤1 day each)
   - **Next cycle** (1–2 weeks)
   - **Strategic** (multi-cycle / architectural)
6. **Modernization roadmap** — a sequenced 3-phase plan that respects ADR-022's Phase 1–3 timeline and the release constraints in CLAUDE.md.
7. **Doc drift list** — every place docs disagree with code.
8. **Command results appendix** — build/lint/test/audit/outdated outcomes and bundle sizes.
9. **Open questions for the human** — decisions only they can make.

Be direct. Prefer fewer, high-confidence, specific recommendations over a long generic list. When done, reply with the report path and the executive summary.
