# Architecture & Modernization Review — 2026-11-30

**Scope:** whole monorepo (`apps/customer`, `apps/fsm`, `apps/ops`, `packages/shared`, `functions/`, `functions-ops/`, rules, CI, docs).
**Branch reviewed:** `feat/P3-E42-camelo-lead-bridge` @ `dc8a084` (with uncommitted doc edits in the working tree).
**Mode:** read-only. No code, rules, ADRs or secrets were changed. Credential files were checked for existence and gitignore status only; their contents were not printed.

---

## 1. Executive summary

**Overall health: good foundation, a few sharp edges.** The codebase is disciplined: strict TypeScript, almost no `any`, full EN/FR key parity, integer-cents money, Toronto-zone dates, emulator rules tests, path-filtered CI, and every build/lint/test command passes (780 tests across 5 suites). The process (ADRs, close reports, handoff) is unusually thorough for a one-developer business.

The main risks are not code style. They are a handful of **correctness and security gaps in places that touch money, PII and first impressions.**

**Top 5 risks**
1. **The ODSP/OSAP earnings meter can be wrong in both directions** (P7 Carla, P13 Marcus). Earnings are added when a shift is *claimed*, never removed on cancel or reassignment, never added when the office assigns a shift, and booked to the month of the claim, not the shift. The monthly rollover is not idempotent and swallows errors (`functions/src/jobs.ts:330`, `:348–379`, `functions/src/scheduled/earnings.ts:13–18`).
2. **Booking PII readable by unverified email.** The bookings read and cancel rules trust `request.auth.token.email` with no `email_verified` check (`firestore.rules:158`, `:161–166`). If the Email/Password provider is enabled (CLAUDE.md says it is), anyone can register a victim's address and read their name, phone and address.
3. **The public homepage ships ≈555 kB gzip of JS, including the admin chart library.** `dist/index.html` modulepreloads `vendor-charts` (403 kB, Recharts, admin-only) and the full Firebase SDK. It also bundles both 104 kB + 118 kB locale files, admin strings included (`apps/customer/src/i18n/index.ts:4–5`). This hurts P2 Travis on mobile.
4. **Live but unused payment surface.** `createPaymentIntent` lets any signed-in user create a Stripe PaymentIntent for an amount they choose, not tied to any booking. It reads `STRIPE_SECRET_KEY` from `process.env`, not Secret Manager (ADR-008). No client code uses it, and P3-E29 forbids payment steps (`functions/src/callable/payments.ts:10–39`).
5. **PII committed to git.** `codebase_export.md` (2.6 MB, last committed 2026-06-21) contains 3 personal email addresses and a stale copy of the code. `docs/HANDOFF.md:38` names the Owner's personal email. Both conflict with the intent of ADR-008.

**Top 5 wins (cheap, high value)**
1. Fix the earnings ledger with a server trigger on `jobs` status/assignee changes, plus an idempotent rollover keyed by month. This protects P7 and P13 directly.
2. Add `request.auth.token.email_verified == true` to the bookings email rules, or turn off the Email/Password provider (human approval: rules).
3. Stop preloading charts on public pages and lazy-load the inactive language plus admin strings. This should cut ~150–200 kB gzip from first load.
4. Remove the Stripe callable, webhook and the unused `@stripe/*` dependencies, after a human confirms.
5. Remove `codebase_export.md`, `coverage/` and `export_codebase.py` from git, and add them to `.gitignore`.

**One-line verdict per area**

| Area | Verdict |
|---|---|
| Architecture & boundaries | Clean split. `packages/shared` is real, but synced copies are committed and roles/types are duplicated in the ops codebase. |
| Data model & management | Schema doc matches the code. Weak spots: the earnings ledger, a few unbounded listeners, and the dev DB has no triggers. |
| Security & compliance | Rules are strong overall. Gaps: `email_verified`, open `customers/{uid}` writes, App Check enforced on 2 of 26 callables, and a long-lived deploy key. |
| Frontend apps | Good routing and lazy pages on the customer site. First-load weight is too high; FSM is one 1.2 MB chunk. |
| Backend / Functions | Well organised by domain; ~50 functions. Mixed secret handling; Zod on only 3 of 10 callable files. |
| Type safety & quality | Excellent: 0 `@ts-ignore`, ~12 `any`, mostly in converters. |
| Testing | 780 passing tests. The claim transaction and earnings lifecycle are untested. |
| Build, CI/CD & DevEx | Solid path filtering and an emulator E2E suite. Uses a JSON service-account key; stray artifacts are tracked. |
| Performance & cost | Fine at today's scale. Watch the all-jobs listener and the 300-booking pipeline listener. |
| Observability & ops | Sentry on apps and functions, plus backups and a restore drill. No alerting is defined in the repo; 3 scheduled jobs swallow their failures. |
| Docs & process | Very strong. Minor drift, and two follow-ups (F18, F21) are about 3 weeks overdue. |

---

## 2. System map

```mermaid
flowchart LR
  subgraph Clients
    C["apps/customer<br/>www.freshnestco.ca<br/>public site + Admin Portal"]
    F["apps/fsm<br/>freshnest-fsm.web.app<br/>Staff PWA"]
    O["apps/ops<br/>ops.freshnestco.ca<br/>Ops Hub (TW v4, EN)"]
  end
  subgraph Shared
    S["packages/shared<br/>types, converters, roles,<br/>domain/* (time, money, pipeline…)"]
  end
  subgraph "Firebase freshnest-aa51e"
    A["Auth<br/>Google, magic link, email/pw<br/>custom claims role"]
    DB1[("Firestore (default)<br/>prod")]
    DB2[("Firestore freshnest-dev<br/>previews")]
    ST[("Storage<br/>gallery, job photos,<br/>agreement PDFs")]
    GCS[("GCS schedule-photos<br/>private, 1-yr lifecycle")]
    BK[("GCS firestore-backups")]
    FD["functions/ (default)<br/>26 callables, 8 domain triggers,<br/>8 audit triggers, 6 schedules,<br/>1 HTTP (Stripe)"]
    FO["functions-ops (ops)<br/>scheduleApi HTTP"]
  end
  EXT["Resend · Twilio · Stripe ·<br/>Camelo · Nominatim"]

  S -. imported .-> C & F
  S -. synced copy .-> FD
  C & F -->|SDK reads/writes + rules| DB1
  C & F -. preview builds .-> DB2
  C & F -->|callables| FD
  O -->|ID token + /api/*| FO
  FO -->|admins allowlist, schedule*| DB1
  FO --> GCS
  FO --> EXT
  FD -->|triggers on (default) only| DB1
  FD --> ST & BK & EXT
  A --> C & F & O
```

**CI/CD**
- `firebase-preview.yml` (PRs): path-filtered `customer`, `fsm`, `functions`, `rules`, `e2e`, `ops`, `ops-e2e`. Previews build against `freshnest-dev`.
- `firebase-deploy.yml` (merge to `main`): rules and indexes after emulator tests, then `functions:default`, then `freshnest-prod` and `freshnest-fsm` hosting.
- `deploy-ops.yml`: manual, lockstep `functions:ops` + `freshnest-ops`, with an `/api/health` SHA smoke check.
- Also: `codeql.yml`, `docs-check.yml`, `security-audit.yml` (daily), `e2e.yml` (weekly), `deploy-rules.yml` (manual).

---

## 3. Scorecard (1 = poor, 5 = excellent)

| # | Area | Score | Why |
|---|---|---|---|
| 1 | Architecture & boundaries | 4 | Clear app split, enforced ADR-022 isolation, real shared domain package. Synced copies committed; ops duplicates roles and types. |
| 2 | Data model & management | 3 | Schema doc accurate and money/time consistent. The earnings ledger is unsound, and the dev DB has no triggers. |
| 3 | Security & compliance | 3 | Deny-by-default rules with good stamps and append-only logs. `email_verified` gap, open `customers` writes, thin App Check, JSON SA key. |
| 4 | Frontend apps | 3 | Lazy public routes, PWA, full i18n parity. First load too heavy; FSM unsplit; mixed data-fetching patterns. |
| 5 | Backend / Functions | 3 | Domain-organised, transactions where it matters most. Secrets mixed, validation partial, dead and one-off functions deployed. |
| 6 | Type safety & quality | 5 | Strict everywhere; 0 `@ts-ignore`; `any` confined to converters. |
| 7 | Testing | 4 | 780 green tests plus rules and emulator E2E. Claim and earnings lifecycle untested. |
| 8 | Build, CI/CD & DevEx | 4 | Path filters, caching, previews, rollback ADR. JSON key auth, stray tracked artifacts, monthly-only Dependabot. |
| 9 | Performance & cost | 3 | Small scale hides it. Charts preloaded publicly, unbounded `jobs` listener. |
| 10 | Observability & ops | 3 | Sentry, backups and a restore drill exist. No alerting-as-code; cron failures are swallowed. |
| 11 | Docs & process | 4 | Excellent traceability. Minor drift; overdue gates; heavy process for small fixes. |

---

## 4. Findings by area

Severity: **C**ritical / **H**igh / **M**edium / **L**ow.

### 4.1 Architecture & boundaries

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| ARCH-01 | M | The synced domain copies in `functions/src/shared/*.ts` are **committed to git**. They match the source today, but nothing stops a hand edit or a stale commit, and every domain change shows up twice in diffs. | `functions/scripts/sync-shared.cjs:14–24`; `git ls-files functions/src/shared` lists 8 files | engineering health |
| ARCH-02 | M | **App dependencies live in the root `package.json`** (react, firebase, zod, i18next, router…), not in each app's manifest. `apps/fsm/package.json` lists only `@freshnest/shared` and Sentry. This hides which app needs what and blocks per-app upgrades. | root `package.json` `dependencies`; `apps/fsm/package.json` | engineering health |
| ARCH-03 | L | Role logic exists three times: `packages/shared/src/roles.ts`, `functions/src/lib/roles.ts` (adds `customer` and an `admins` reference), and `functions-ops/src/who.ts`. `packages/shared/src/types` also has no Zod schemas, so each side re-validates differently. | `docs/HANDOFF.md:128` names all three; `diff` of role literals | P12, P16 |
| ARCH-04 | L | `@freshnest/shared` exports raw `.ts` (`"main": "./src/index.ts"`). That works with Vite but can't be consumed by `functions/` or `functions-ops/` without the sync script. A bundled functions build would remove that need. | `packages/shared/package.json` | engineering health |
| ARCH-05 | L | **ADR-022 path is on track.** Phase 1 code is merged and the cutover is waiting on a human (H11). The cheapest exit from the ops exception is to move `My week`, clock-in and photos into `apps/fsm` first (Phase 2, already planned). After that, `apps/ops` is office-only and can be ported report by report onto TW v3 and `functions/` callables. Each report only needs a data-source swap, not a rewrite of the pay engine. | ADR-022 §4–6; `docs/HANDOFF.md:68–69` | P11, P14, P12 |

### 4.2 Data model & data management

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| DATA-01 | **H** | **The earnings ledger is not sound.** `currentMonthEarningsCents` is incremented only inside `claimJob`. It is never decremented on cancel, unassign or reassign. It is never incremented when the office assigns a shift from the Dispatch Board. It is credited to the month of the claim, not the month of the shift. The only other writer is the monthly reset. The Safe-to-Earn meter and the pre-claim cap check (`jobs.ts:280–282`) therefore drift from reality, either wrongly blocking a claim or letting someone over their benefit cap. | `functions/src/jobs.ts:330–333` (only increment); `grep currentMonthEarningsCents functions/src` shows no other writer; no `increment` on staff anywhere | **P7, P13** |
| DATA-02 | **H** | **The monthly rollover is not idempotent and fails silently.** A second run (scheduler retry or manual re-run) appends a duplicate `{month, totalCents: 0}`. Errors are caught and only logged, so a failed rollover leaves last month's total in place and can lock staff out of shifts all month. It also writes every staff doc in one batch, which caps at 500. | `functions/src/jobs.ts:348–379`; `functions/src/scheduled/earnings.ts:13–18` | P7, P13 |
| DATA-03 | M | **The dev DB has no triggers.** Every Firestore trigger is pinned to `database: '(default)'`, so bookings, pipeline, audit and job triggers never fire for `freshnest-dev`. Preview QA therefore never exercises emails, SMS, the audit trail or pipeline automation. Some callables also hardcode `(default)` regardless of where the caller is (`listOpenShifts`), so a preview FSM build lists **production** shifts. | `functions/src/triggers/booking.ts:28,169,233`; `triggers/pipeline.ts:23`; `triggers/job.created.ts:14`; `callable/shifts.ts:29` | P12, engineering health |
| DATA-04 | M | **The client chooses the database for some callables.** `leads.ts` takes `databaseId` from the request (`z.enum(['(default)','freshnest-dev'])`). The value is constrained, but routing is decided by the caller rather than by the deployment. | `functions/src/callable/leads.ts:34,120,125,138` | P16 |
| DATA-05 | M | **The pipeline view silently truncates.** It subscribes to the latest 300 bookings and filters "open" leads on the client. Once total bookings pass 300, older open leads disappear from "My leads" with no indication. | `apps/customer/src/components/admin/hooks/usePipeline.ts:35` | P16 Ryan, P12 Lauren |
| DATA-06 | M | **The Admin Portal listens to every job ever created, live.** There is no date window and no limit. Read cost and memory grow linearly forever. | `apps/customer/src/lib/firebase/firestore.ts:399` (`subscribeToJobs`) | P12 |
| DATA-07 | L | **A listener is used as a prefetch hack.** `MyJobsPage` opens one live listener per upcoming job's template with a no-op callback, just to warm the offline cache. A one-off `getDoc` per template would do the same. | `apps/fsm/src/pages/MyJobsPage.tsx:46–51` | P8, P10 |
| DATA-08 | L | Hand-written converters use `any` and do no runtime validation, so a malformed doc fails deep in the UI instead of at read time. | `packages/shared/src/firebase/converters.ts:27–190` | engineering health |
| DATA-09 | L | The `reports` collection (analytics cache) is written by `getAnalyticsKPIs` but isn't documented as a collection in `firestore-schema.md` and has no explicit rule (it is covered only by the catch-all deny). | `functions/src/callable/analytics.ts:71` | P12 |
| DATA-10 | info | **What's good:** the schema doc matches every collection used in code (automated cross-check found 0 undocumented collections). Money is integer cents everywhere. Backups exist (W0-5) and the restore drill was verified. The `schedule*` collections are server-only (`firestore.rules:340–350`). | — | — |

### 4.3 Security & compliance

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| SEC-01 | **H** | **Bookings read and cancel trust an unverified email.** `request.auth.token.email == resource.data.email` has no `email_verified` check. The customer app only *uses* magic link and Google, but the Firebase Auth REST `signUp` endpoint works whenever the Email/Password provider is enabled (CLAUDE.md lists it). An attacker can register a victim's address and read or cancel their bookings, exposing name, phone and address (PIPEDA). `functions-ops` already does this check correctly. | `firestore.rules:158`, `:161–166`; compare `functions-ops/src/index.ts:53` | P1–P6 |
| SEC-02 | M | **`customers/{uid}` accepts any write.** There is no schema, size or key whitelist, so a customer can store arbitrary data in their own doc. That's low exposure today, but it's the only user-writable doc with no shape rule. | `firestore.rules:290–292` | P1–P6 |
| SEC-03 | M | **Public `bookings` and `reviews` creates have no `hasOnly`, and reviews have no text length limit.** A public caller can attach arbitrary extra fields, including a hand-crafted `pipeline` map that sets lead ownership. Bookings is already tracked as F13 (human approval); reviews isn't tracked. | `firestore.rules:49–156` (`pipeline is map` only), `:202–209`; `ACTIVE_CYCLE` F13 | P2, P16 |
| SEC-04 | M | **App Check is enforced on 2 of 26 callables** (the public agreement pair). Staff and office callables rely on auth alone, which is acceptable. But `apps/fsm` uses `ReCaptchaV3Provider` while the customer app and CLAUDE.md say reCAPTCHA Enterprise, and `apps/ops` has no App Check at all. | `functions/src/callable/agreements.ts:629,734`; `apps/fsm/src/lib/firebase/firebase.ts:5,17`; `apps/customer/src/lib/firebase/firebase.ts:4,23` | P11, P12 |
| SEC-05 | M | **The Stripe surface contradicts P3-E29.** `createPaymentIntent` creates manual-capture PaymentIntents for any signed-in user (customer accounts are free via magic link), for a caller-chosen amount, not tied to a booking. Stripe keys come from `process.env`, not `defineSecret` (ADR-008 §4). `@stripe/react-stripe-js` and `@stripe/stripe-js` are installed in `apps/customer` with zero imports. | `functions/src/callable/payments.ts:10–39`, `:23`; `functions/src/triggers/booking.ts:210,251`; `grep @stripe apps/customer/src` returns nothing | P2, P3 |
| SEC-06 | M | **CI deploys with a long-lived JSON service-account key**, written to disk in 3 workflows. Workload Identity Federation (OIDC) removes the standing credential. | `.github/workflows/firebase-deploy.yml:82–88,115–121`; `deploy-ops.yml:71–77` | engineering health |
| SEC-07 | M | **PII in git.** `codebase_export.md` (tracked, 2.6 MB) contains 3 personal email addresses and a Firebase web key (the key is client-safe; the emails are not). `docs/HANDOFF.md:38` puts the Owner's personal email in a committed doc. ADR-008 already purged `.env.production` for exactly this reason. | `git ls-files codebase_export.md`; pattern scan (addresses not reproduced here) | P12 |
| SEC-08 | L | **Hosting headers.** The customer and FSM CSPs allow `script-src 'unsafe-inline'` and send no HSTS, `Referrer-Policy` or `Permissions-Policy`. Ops sends all of these but its CSP is `Report-Only`. | `firebase.json` hosting `freshnest-prod`, `freshnest-fsm`, `freshnest-ops` headers | P1–P6 |
| SEC-09 | L | **Dependency advisories:** `apps/ops` has 4 high (`firebase` → `@grpc/grpc-js`), `functions-ops` 1 high (`body-parser` DoS) + 7 moderate, `functions` 7 moderate (`firebase-admin` 13 → `uuid`). Root: 0. | `npm audit --omit=dev` (Appendix) | engineering health |
| SEC-10 | L | `referrals/{code}` is world-readable. That's fine for checking a code exists, but confirm the docs hold no referrer PII, and note P3-E29 bans showing referral rewards publicly. | `firestore.rules:218–223` | P2 |
| SEC-11 | info | **What's good:** deny-by-default catch-alls in Firestore and Storage. Create-only photo evidence. Append-only `leadNotes`, `auditLog` and `payRates`. Server-only agreements with hashed tokens. Rules tests gate deploys (ADR-018). The admin SDK key on disk is gitignored (`.gitignore:40`). | — | — |

### 4.4 Frontend apps

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| FE-01 | **H** | **Public first load ≈ 555 kB gzip JS.** `dist/index.html` modulepreloads `index` (185 kB gz), `vendor-firebase` (196 kB gz), **`vendor-charts` (115 kB gz, admin-only Recharts)**, `vendor-motion` (41 kB gz) and `useTranslation` (18 kB gz). Charts and admin Firebase modules shouldn't load for a visitor asking for a quote. | `apps/customer/dist/index.html` preload list; build output (Appendix); `apps/customer/vite.config.ts` `manualChunks` | **P2 Travis**, P3, P5 |
| FE-02 | M | **Both locales, admin strings included, ship in the main chunk** (en 104 kB + fr 118 kB raw, 1,631 keys each), statically imported. Public visitors download every Admin Portal string in both languages. | `apps/customer/src/i18n/index.ts:4–5` | P2, P1, P5 |
| FE-03 | M | **The FSM is a single 1.23 MB JS chunk** with no lazy routes and no `manualChunks`. The first open on a cleaner's phone over mobile data is slow, though later opens are cached by the PWA. | `apps/fsm/dist/assets/index-BYDbIR6C.js` (1,231,105 B); `apps/fsm/vite.config.ts` | P8, P10, P11 |
| FE-04 | M | **Data-fetching patterns are mixed.** 18 files use hand-rolled `useEffect` + `onSnapshot`/`getDocs` with local state, versus 10 using TanStack Query and 8 importing `@tanstack-query-firebase`. CLAUDE.md names TanStack Query as the standard. This means duplicated loading/error code, no shared cache and harder tests. | `grep` counts; e.g. `usePipeline.ts:33–52`, `usePolicySettings.ts:55,92`, `CustomerBookingsPage.tsx:27` | P12, P16 |
| FE-05 | L | **`sw.js` matches the year-long `immutable` rule.** The `**/*.@(js|css|woff2)` header in `firebase.json` also covers `sw.js` and `registerSW.js`. Browsers bypass HTTP cache for the top-level SW script by default (`updateViaCache: 'imports'`), but intermediaries and `registerSW.js` don't. Ops does this correctly with an explicit `no-cache`. | `firebase.json` `freshnest-prod`/`freshnest-fsm` headers vs `freshnest-ops` | P8, P11 |
| FE-06 | L | **42 `text-xs`/`text-sm` uses on public (non-admin) customer pages.** Each should be checked against P3's 16px minimum for body copy; captions may be fine. | `grep` in `apps/customer/src/pages`, `components` (excl. `admin`), e.g. `Gallery.tsx`, `CustomerBookingsPage.tsx`, `AirbnbTurnoverPage.tsx` | P3 Margaret |
| FE-07 | L | **React Compiler lint warns "Compilation Skipped: incompatible library"** in 2 places. Harmless, but worth knowing before turning on the compiler (FNC 0035 has it on hold). | `npm run lint` output | engineering health |
| FE-08 | info | **What's good:** 52 lazy routes in the customer app. EN/FR keys 100% matched (1,631 / 240), and the 50 identical strings are proper nouns or brand. A lint rule blocks UTC dates. No `rounded-lg` drift. Axe a11y E2E spec exists. | — | P1, P3, P5 |

### 4.5 Backend / Cloud Functions

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| FN-01 | M | **Zod is used in only 3 of 10 callable files** (`agreements`, `camelo`, `leads`). The rest cast `request.data as {...}` (`job.ts:12`, `staff.ts:28,169`, `payments.ts:16`, `auth.ts` ×8). FNC 0034 already chose "Zod for new routes" for ops. | `functions/src/callable/*.ts` | P12 |
| FN-02 | M | **Secret handling is mixed.** Resend, Twilio and Camelo use `defineSecret`. Stripe, `FROM_EMAIL`, `CLIENT_APP_URL`, `OWNER_PHONE` and `SENTRY_DSN` use `process.env`. Secrets should be `defineSecret`; non-secret config should be `defineString` so it's declared and validated at deploy. | `functions/src/lib/shared.ts:12–43`; `triggers/booking.ts:62,210,251`; `scheduled/reviews.ts:34,62` | engineering health |
| FN-03 | L | **Dead or one-off functions are still deployed:** `onStaffUpdatedTrigger` (no-op, F17), `migrateComplianceRecords` (one-off migration callable), and Stripe (SEC-05). Each is a Cloud Run service with its own attack surface and deploy time. | `functions/src/triggers/staff.ts:7–13`; `functions/src/index.ts:34` | engineering health |
| FN-04 | L | **About 50 functions in `default`**, each a separate gen-2 service. 8 audit triggers plus 8 domain triggers fire on the same writes, doubling invocations for audited collections. This is fine at today's volume; one `onDocumentWritten` dispatcher per collection would halve it. | `functions/src/index.ts`; `triggers/audit.ts:31–38` | engineering health |
| FN-05 | L | **`firebase-admin` 13 in `functions` vs 14 in `functions-ops`.** `typescript` ^5 vs ~7. Node 22 everywhere (maintenance LTS until April 2027), so plan a Node 24 move. | `functions/package.json`, `functions-ops/package.json` | engineering health |
| FN-06 | L | `scheduleApi` runs with `maxInstances: 2` plus an in-memory Camelo cache. That's fine for the office, but a burst at the Monday 8 am clock-in from all cleaners would queue. Revisit when cleaners move to FSM. | `functions-ops/src/index.ts` `onRequest` options | P11, P14 |
| FN-07 | info | **What's good:** transactions where money moves (`claimJob`, agreements, settings, leads), `timeZone: BUSINESS_TZ` on all schedules, server-only agreements with failed-attempt counters, a dry-run guard on the Camelo bridge in dev. | `functions/src/jobs.ts`, `callable/agreements.ts:778` | — |

### 4.6 Type safety & code quality

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| TS-01 | L | `any`: 9 in `packages/shared` (all in `converters.ts`), 2 in `functions`, 1 in ops. `as unknown as`: 9 in customer (Firestore write casts in `firestore.ts`). 0 `@ts-ignore` anywhere. | grep counts (Appendix) | engineering health |
| TS-02 | L | **Large files to split when touched next:** `callable/agreements.ts` (1,022 lines), `DispatchBoard.tsx` (886), `ops/DashboardView.tsx` (879), `ops/LiveView.tsx` (750), `LeadDetailPanel.tsx` (700). | Appendix §8.3 | P12 |
| TS-03 | L | 197 `console.*` calls in non-test code (70 in functions). Functions should use `firebase-functions/logger` for structured logs; only 5 files do. | grep counts | engineering health |

### 4.7 Testing

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| TEST-01 | M | **The claim transaction and earnings lifecycle are untested.** Eligibility helpers are tested (`openShifts.test.ts`), and the rollover is tested only for its cron string (`scheduleZones.test.ts:19`). Nothing covers `executeClaimJob`, `rollOverAllStaffEarnings`, cancel→earnings or office-assign→earnings. This is exactly where DATA-01/02 live. | `functions/test/*.ts` | P7, P13 |
| TEST-02 | L | **Trigger handlers aren't unit-tested** (`onBookingCreated` emails in the client's language, reminders at 09:00). They're partially covered by `bookingMessages.test.ts` and E2E. | `functions/test/` listing | P1, P5, P14 |
| TEST-03 | L | **The ADR-019 E2E trial review (F21) is about 3 weeks overdue.** E2E is still non-required on PRs. | `docs/HANDOFF.md:63` | P2, P3 |
| TEST-04 | L | `coverage/` is from 2026-09-30, covers only 14 early files, and is **tracked in git**. It is not a usable coverage signal. | `git ls-files coverage` | engineering health |
| TEST-05 | info | **What's good:** 780 tests, all green (customer 169, fsm 60, functions 156, ops 302, ops-functions 93). Plus rules tests, emulator Playwright persona flows and ops E2E with a fake Camelo. | Appendix | — |

### 4.8 Build, CI/CD & DevEx

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| CI-01 | M | **Stray artifacts tracked in git:** `codebase_export.md` (2.6 MB, stale since June, contains PII), `export_codebase.py`, `coverage/` (14 files). Untracked noise sits in the root: `tsconfig.app.tsbuildinfo`, `test-results/`, `functions/firestore-debug.log`. | `git ls-files`; `ls` root | engineering health |
| CI-02 | L | **Dependabot runs monthly for all 6 ecosystems.** Security PRs still arrive immediately, but monthly version PRs let majors pile up: `firebase` 13, `framer-motion` 14, `resend` 6, `twilio` 6, `@hookform/resolvers` 7, `@sentry/*` 11 are all one major behind. Use weekly grouped minor/patch updates. | `.github/dependabot.yml`; `npm outdated` (Appendix) | engineering health |
| CI-03 | L | **Vite config warnings:** `__dirname` is unsupported by the coming native config loader, and chunks exceed 500 kB. Use `import.meta.dirname`. | build output | engineering health |
| CI-04 | info | **What's good:** path-filtered jobs (ADR-013/014), `npm` cache, preview channels on `freshnest-dev`, rules tests before deploy, functions deployed before hosting (`needs: [changes, functions]`), lockstep ops deploy with a SHA health check. | `firebase-deploy.yml:67–211` | — |

### 4.9 Performance & cost

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| PERF-01 | M | FE-01, FE-02, FE-03 (bundle weight). | — | P2 |
| PERF-02 | M | DATA-06 (all-jobs live listener) and DATA-05 (300-doc pipeline listener) are the main Firestore read hot spots that grow with the business. | — | P12, P16 |
| PERF-03 | L | `listOpenShifts` reads every unassigned job plus every job ever assigned to the caller on each call. Add a date window (`scheduledDate >= today`). | `functions/src/callable/shifts.ts:33–37` | P7, P8, P9 |
| PERF-04 | L | The public site is a client-rendered SPA. Pre-render for crawlers and social cards is tracked as F6 (needs ADR). Static pre-render of `/`, `/services/*` and `/locations/*` would also help LCP for P2. | `ACTIVE_CYCLE` F6 | P2, P4, P5 |

### 4.10 Observability & operations

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| OBS-01 | M | **Three scheduled jobs swallow failures** (`try/catch → logError`, no rethrow): the earnings rollover (P7), the lead digest (P16) and the review-request emails. Cloud Scheduler sees success, so nothing retries and nothing alerts. `backup.ts` rethrows correctly; `reminders.ts` and `renewals.ts` don't catch, so their errors do surface. | `functions/src/scheduled/earnings.ts:14–18`, `leadDigest.ts`, `reviews.ts` | P7, P16, P1–P6 |
| OBS-02 | M | **No alerting is defined in the repo.** There are no Cloud Monitoring alert policies, uptime checks on `www.freshnestco.ca` or `freshnest-fsm`, or Sentry alert rules as code. Only ops has `/api/health`. Billing budgets exist (W0-5). | Repo search; `docs/runbooks/` | P12 |
| OBS-03 | info | **What's good:** Sentry in customer, FSM and functions. Server-side audit triggers with a `lastChange` stamp (P12). Native backups plus a daily export and a verified restore drill. Ops has its own client-error log (FNC 0027). | — | — |

### 4.11 Docs & process

| ID | Sev | Finding | Evidence | Persona |
|---|---|---|---|---|
| DOC-01 | L | **Two gates are overdue since ~2026-11-11:** F18 (make the `lastChange` stamp required in rules) and F21 (E2E trial review). | `docs/HANDOFF.md:62–63` | P12 |
| DOC-02 | L | **The AGY 3-phase gate (3-strategy plan + halt) applies to every epic, including small fixes.** For items like F7 (a URL fix) or F17, a lightweight "fast lane" (spec plus one strategy, same auditors and tests) would cut overhead without losing traceability. | `CLAUDE.md` AGY gate | engineering health |
| DOC-03 | L | **Doc drift could be partly automated.** The collection-vs-schema cross-check used in this review (0 misses) could run in `docs-check.yml`. The same goes for checking that every `functions/src/index.ts` export appears in a docs inventory. | `.github/workflows/docs-check.yml` | engineering health |

---

## 5. Recommendations

Sorted by priority within each group. "ADR?" names the ADR a change would supersede or the new ADR it needs.

### 5.1 Quick wins (≤ 1 day each)

| ID | Recommendation | Findings | Impact | Effort | Persona | ADR? | First step |
|---|---|---|---|---|---|---|---|
| R1 | Add `&& request.auth.token.email_verified == true` to the bookings customer read and cancel rules, **or** disable the Email/Password provider if no one uses it. Add a rules test that an unverified token is denied. | SEC-01 | H | S | P1–P6 | No (rules change; human approval in PR) | Check Auth console → Sign-in providers; write the failing rules test. |
| R2 | Make the rollover idempotent and loud. Skip if `earningsHistory` already has `lastMonthStr`, chunk batches to ≤ 450, and **rethrow** after logging so Scheduler retries and logs at ERROR. | DATA-02, OBS-01 | H | S | P7, P13 | No | Unit test: run twice gives one history entry; failure rejects. |
| R3 | Stop public pages loading admin code. Remove `vendor-charts` from the eager graph (find which entry import pulls it in, then keep Recharts reachable only from `AdminPage`). Check `dist/index.html` has no `vendor-charts` preload. | FE-01 | H | S | P2, P3 | No | `npx vite build` + `stats.html`: find the importer of `recharts`/`d3-*` in the entry graph. |
| R4 | Remove git-tracked artifacts: `git rm --cached codebase_export.md export_codebase.py coverage/` and add them to `.gitignore`, along with `test-results/`, `*.log` and `tsconfig.app.tsbuildinfo`. Decide with the human whether to purge history (ADR-008 precedent, `scripts/cleanup-git-history.sh`). Move the Owner email in `HANDOFF.md:38` to a role reference. | SEC-07, CI-01, TEST-04 | M | S | P12 | No | PR removing the files; human decides on the history purge. |
| R5 | Retire the Stripe surface: delete `createPaymentIntent`, `stripeWebhookHandler` and the Stripe refund code in `triggers/booking.ts`; remove `@stripe/*` from `apps/customer`; remove the `stripe*` booking rule fields. This needs a forced deploy, so bundle it with F17. | SEC-05, FN-03 | M | S | P2, P3 (P3-E29) | No (aligns with P3-E29); human confirms N-4 reversal | Ask the owner to confirm the 2026-10-27 "keep" decision is void under P3-E29. |
| R6 | Add `no-cache` headers for `/sw.js`, `/registerSW.js`, `/index.html` and `/manifest.webmanifest` on `freshnest-prod` and `freshnest-fsm` (copy the ops block). Add `Strict-Transport-Security` and `Referrer-Policy`. | FE-05, SEC-08 | M | S | P8, P11, P1–P6 | No | Edit `firebase.json`; verify with `curl -I` on a preview channel. |
| R7 | Bump the advisories: `firebase` in `apps/ops` (grpc-js), `body-parser` transitive in `functions-ops`, `firebase-admin` 13→14 in `functions`. | SEC-09, FN-05 | M | S | engineering health | No | `npm audit fix` per lockfile, then rerun tests. |
| R8 | Switch Dependabot to weekly with `groups` for minor/patch per ecosystem; keep majors as separate PRs. | CI-02 | L | S | engineering health | No | Edit `.github/dependabot.yml`. |
| R9 | Close the overdue gates: F21 (E2E → required check, new ADR) and F18 (stamp required, rules). | DOC-01, TEST-03 | M | S | P2, P3, P12 | New ADR (follows ADR-019) | Pull the last 3 weeks of `e2e` job runs and count flakes. |

### 5.2 Next cycle (1–2 weeks)

| ID | Recommendation | Findings | Impact | Effort | Persona | ADR? | First step |
|---|---|---|---|---|---|---|---|
| R10 | **Earnings ledger rebuild.** Move earnings accounting out of `claimJob` into an `onDocumentWritten('jobs/{id}')` handler. It credits the shift's **scheduled month** when a job becomes assigned (claim *or* office assign), debits on cancel/unassign/reassign, and is idempotent via a per-job ledger entry (`staff/{id}/earningsLedger/{jobId}`, which needs a schema doc update). `claimJob` keeps the *check*. Add a one-off reconcile script. Cover it with tests (TEST-01). | DATA-01, TEST-01 | H | M | **P7, P13** | Probably (changes the meaning of `financials`; also touches W0-6) | Phase A plan; write failing tests for cancel and office-assign. |
| R11 | **Split i18n.** Use `public` and `admin` namespaces, and lazy-load the inactive language and the `admin` namespace (e.g. `i18next-resources-to-backend` with dynamic `import()`). Keep `noPricing.test.ts` and the EN/FR parity tests working across namespaces. | FE-02 | M | M | P2, P1, P5 | No (stays react-i18next per ADR-006) | Measure the main chunk after moving `admin.*` keys. |
| R12 | **FSM code splitting.** Lazy-load the page routes (`JobPage`, `ProfilePage`, `ShiftBoardPage`, `MyLeadsPage`) and add `manualChunks` for Firebase like the customer app has. Keep the PWA precache so offline still works. | FE-03 | M | S–M | P8, P10, P11 | No | Add `lazy()` to the router file; compare build output. |
| R13 | **Bound the growing queries.** `subscribeToJobs` gets a date window (e.g. -30/+60 days) with on-demand history. The pipeline becomes a server-side query on `pipeline.stage in open stages` (add an index) instead of the latest 300 bookings. `listOpenShifts` gets `scheduledDate >= today`. | DATA-05, DATA-06, PERF-03 | M | M | P12, P16, P7–P9 | No | Add the composite index to `firestore.indexes.json` and its rules tests. |
| R14 | **Make the dev DB first-class.** Register each trigger for both databases (a small factory `forDatabases(['(default)','freshnest-dev'], …)`). Derive the target DB from `event.database` / deploy config, not the request body. Make `listOpenShifts` honour the caller's DB the same way. Keep the outbound-email/SMS dry-run in dev. | DATA-03, DATA-04 | M | M | P12, engineering health | Extends ADR-002 (new ADR advisable) | Spike: duplicate `auditBookings` for `freshnest-dev` and check it in a preview. |
| R15 | **Validation & secrets hygiene in `functions/`.** Add a Zod schema to every callable (`job`, `staff`, `auth`, `settings`, `analytics`) via a tiny `typedCall(schema, handler)` wrapper. Move all secrets to `defineSecret` and all config to `defineString`. Switch functions to `logger`. | FN-01, FN-02, TS-03 | M | M | P12 | No | Write the wrapper and convert `job.ts` first. |
| R16 | **Lock down `customers/{uid}`** (key whitelist and sizes), **reviews create** (`hasOnly`, `text.size() <= 2000`) and **F13 bookings** (`hasOnly`, `pipeline` not client-settable). | SEC-02, SEC-03 | M | S | P1–P6, P16 | No (rules; human approval) | Draft the rules with emulator tests in one PR. |
| R17 | **Alerting baseline.** Add Cloud Monitoring log-based alerts on `severity>=ERROR` from scheduled functions, uptime checks on `/`, `freshnest-fsm` and `ops/api/health`, and Sentry issue alerts to the Owner. Document them in `docs/runbooks/alerts.md`. | OBS-01, OBS-02 | M | S–M | P12, P7, P14 | No | Operator step (needs console access); the agent drafts the runbook. |
| R18 | **Workload Identity Federation for CI.** Replace `FIREBASE_SERVICE_ACCOUNT` with `google-github-actions/auth` OIDC in the 3 deploy workflows, then delete the JSON key. | SEC-06 | M | S | engineering health | Amends ADR-008 (new ADR) | Human creates the WIF pool and provider; the agent edits the workflows. |

### 5.3 Strategic (multi-cycle / architectural)

| ID | Recommendation | Findings | Impact | Effort | Persona | ADR? | First step |
|---|---|---|---|---|---|---|---|
| R19 | **One data layer.** Standardise on TanStack Query for all Firestore reads (`@tanstack-query-firebase` for live data), with shared query-key factories in `packages/shared`. Migrate the 18 `useEffect` listeners as they're touched. Add a lint rule banning raw `onSnapshot` in components. | FE-04 | M | L | P12, P16, P8 | No (already the stated stack) | Write `queryKeys.ts`; migrate `usePipeline` as the template. |
| R20 | **Shared schemas, not just types.** Define each collection once as a Zod schema in `packages/shared/src/schemas/`, derive TS types with `z.infer`, use them in converters (replacing `any`), callables and `functions-ops`. Generate the `firestore-schema.md` tables from them, which ends doc drift for fields. | DATA-08, ARCH-03, FN-01 | H | L | P12, engineering health | New ADR (schema-as-code; ADR-003 covers forms only) | Pilot with `bookings`, the most-shared shape. |
| R21 | **Bundle functions instead of syncing sources.** Build `functions/` (and later `functions-ops/`) with esbuild/tsup so it can import `@freshnest/shared` directly. Stop committing `functions/src/shared/`. Move app deps into each app's `package.json` (ARCH-02). | ARCH-01, ARCH-02, ARCH-04 | M | M | engineering health | No (implementation detail; ADR-022 isolation unaffected) | Prototype `tsup` for `functions/` and check `lib/index.js` deploys in the emulator. |
| R22 | **Static pre-render of public pages** (F6). Use `vite-react-ssg` or a build-time prerender for `/`, `/services/*`, `/locations/*`, `/faq`, in both languages. This improves LCP for P2, AI/social previews, and the location pages for P4/P5. | PERF-04 | M | M | P2, P4, P5 | New ADR (amends ADR-005 multipage SPA) | Phase A with 3 strategies (prerender plugin vs SSG vs Hosting + Cloud Run SSR). |
| R23 | **Exit the ADR-022 exception in report-sized steps.** After the pay gate, move each ops report to read Fresh Nest data through `functions/` callables (with nightly parity), and port its screen to `apps/customer` Admin (TW v3, i18n) or keep it in `apps/ops` until the last one moves. Decommission `functions-ops` when `scheduleApi` has no routes left. | ARCH-05 | H | L | P12, P16, P11, P14 | Closes ADR-022 (new ADR at end) | Rank ops reports by usage and data dependency; start with the read-only ones. |
| R24 | **Consolidate trigger fan-out** (one `onDocumentWritten` per collection that dispatches audit plus domain handlers) and plan the **Node 24** runtime move before Node 22 EOL (April 2027). | FN-04, FN-05 | L | M | engineering health | No | Inventory triggers per collection; merge `bookings` first. |

---

## 6. Modernization roadmap

Respects ADR-022's phases, EN/FR only, no public pricing, and Tailwind v3 for customer/FSM.

**Phase 1 — Harden what's live (now → Ops pay gate, ~2–3 weeks)**
- Quick wins R1–R9 (security, earnings rollover, bundle preload, repo hygiene, headers, advisories, overdue gates).
- R10 earnings ledger (P7/P13 safety) and R16 rules tightening, both with human rules approval.
- R17 alerting and R18 WIF. These are operator steps alongside the H11 cutover, which already needs console access.
- Exit criteria: no High findings open; the public first load is below ~350 kB gzip; E2E is a required check.

**Phase 2 — Lean and consistent (FSM Wave 1, alongside moving cleaner screens into `apps/fsm`)**
- R11 i18n split, R12 FSM splitting (do this before adding My week, clock-in and photos to FSM so the bundle doesn't double), R13 bounded queries, R14 dev-DB triggers, R15 validation and secrets.
- Start R19 (data layer) and R20 (shared Zod schemas) on the new FSM screens first, so new code is born in the target pattern.
- R21 bundled functions, so the new shared client/site model (W1-1/W1-2) is imported, not synced.

**Phase 3 — Converge (FSM Waves 2–3 / Camelo cutover)**
- R23 report-by-report exit from `apps/ops`/`functions-ops`, ending the TW v4 / TS 7 / firebase-admin 14 split.
- R22 pre-render (once public content stabilises), R24 trigger consolidation and the Node 24 move.
- Finish R19/R20 across the Admin Portal; generate schema docs from code.

---

## 7. Doc drift list

| # | Doc says | Code says | Where |
|---|---|---|---|
| 1 | FSM DB routing is in `apps/fsm/src/lib/firebase.ts` | The file is `apps/fsm/src/lib/firebase/firebase.ts`; `apps/fsm/src/lib/firebase.ts` doesn't exist | `CLAUDE.md` Firebase Architecture |
| 2 | App Check uses "reCAPTCHA Enterprise" | FSM uses `ReCaptchaV3Provider`; ops has none | `CLAUDE.md` Stack; `apps/fsm/src/lib/firebase/firebase.ts:5` |
| 3 | Stack: "TanStack Query v5 + `@tanstack-query-firebase/react`" | 18 files use raw `useEffect` listeners; only 8 import the Firebase adapter | `CLAUDE.md` Stack |
| 4 | Customer site never shows payment steps (P3-E29) | Stripe callable, webhook and client deps are still deployed/installed | `CLAUDE.md` Rule 3; `functions/src/callable/payments.ts` |
| 5 | ADR-008: runtime secrets via Secret Manager | Stripe keys and some config read from `process.env` | `functions/src/callable/payments.ts:23`; `triggers/booking.ts:210,251` |
| 6 | ADR-008: no PII in committed config | `codebase_export.md` (3 personal emails) and `HANDOFF.md:38` | repo root; `docs/HANDOFF.md` |
| 7 | ADR-002: preview channels use `freshnest-dev` (implying full isolation) | Triggers run only on `(default)`; `listOpenShifts` always reads `(default)` | `functions/src/triggers/*.ts`; `callable/shifts.ts:29` |
| 8 | `reports` analytics cache collection | Not described as a collection in `firestore-schema.md`; no explicit rule | `functions/src/callable/analytics.ts:71` |
| 9 | CLAUDE.md: "Auth (email/password + Google + magic-link)" | No client code creates email/password accounts. If the provider is still enabled it is attack surface only (SEC-01) | `apps/customer/src/hooks/useCustomerAuth.ts` |

Verified as **accurate**: the ADR-020 lint rule exists in `apps/customer/eslint.config.js:28–34` and `apps/fsm/eslint.config.js`; `GEMINI.md` is a symlink to `CLAUDE.md`; every collection used in code appears in `firestore-schema.md`; EN/FR key parity is 100%.

---

## 8. Command results appendix

### 8.1 Build / lint / test (all run 2026-11-30 in Codespace)

| Command | Result | Time |
|---|---|---|
| `npm run build` | ✅ pass (warning: chunks > 500 kB; `__dirname` in vite config) | 49 s |
| `npm run lint` | ✅ 0 errors, 2 warnings (React Compiler "incompatible library") | 73 s |
| `npm run test:customer` | ✅ 28 files / 169 tests | 63 s |
| `npm run test:fsm` | ✅ 11 files / 60 tests | 24 s |
| `npm --prefix functions run build` | ✅ pass | 41 s |
| `npm --prefix functions test` | ✅ 22 files / 156 tests | 24 s |
| `npm run build:ops` | ✅ pass | 5 s |
| `npm run lint:ops` | ✅ pass | 1 s |
| `npm run test:ops` | ✅ 302 tests | 9 s |
| `npm run build:ops:functions` | ✅ pass | 1 s |
| `npm run test:ops:functions` | ✅ 93 tests | 4 s |
| Rules tests, customer E2E, ops E2E | ⏭ not run (need Java/emulators; outside this review's budget) | — |

### 8.2 `npm audit --omit=dev`

| Lockfile | Low | Moderate | High | Critical | Notable |
|---|---|---|---|---|---|
| root | 0 | 0 | 0 | 0 | — |
| `functions` | 1 | 7 | 0 | 0 | `firebase-admin` 13 → `google-gax`/`uuid` |
| `functions-ops` | 1 | 7 | 1 | 0 | `body-parser` DoS (high); `qs`, `minimatch`, `glob` |
| `apps/ops` | 0 | 0 | 4 | 0 | `firebase` → `@grpc/grpc-js` |

### 8.3 `npm outdated`: majors behind

- **root:** `firebase` 12→13, `framer-motion` 12→14, `i18next` 26→27, `@hookform/resolvers` 5→7, `@sentry/react` 10→11, `@testing-library/jest-dom` 6→8, `jsdom` 29→31, `@vitest/coverage-v8` 4→5, `@firebase/rules-unit-testing` 5→6, `@stripe/*` (remove, R5).
- **functions:** `firebase-admin` 13→14, `resend` 4→6, `twilio` 5→6, `stripe` 22→23, `@sentry/node` 10→11, `typescript` 5→7.
- **functions-ops / apps/ops:** patch and minor only (plus `firebase` 12→13).

### 8.4 Type-safety and hygiene counts (non-test source)

| Package | `any` | `@ts-ignore` | `eslint-disable` | `as unknown as` | `console.*` | src LOC | test files |
|---|---|---|---|---|---|---|---|
| apps/customer | 0 | 0 | 1 | 9 | 53 | 24,113 | 28 |
| apps/fsm | 0 | 0 | 0 | 0 | 27 | 4,451 | 11 |
| apps/ops | 1 | 0 | 3 | 0 | 1 | 15,015 | 33 |
| packages/shared | 9 | 0 | 0 | 0 | 1 | 3,305 | 3 |
| functions | 2 | 0 | 0 | 1 | 70 | 10,498 | 22 (in `test/`) |
| functions-ops | 0 | 0 | 0 | 0 | 29 | 3,976 | 2 + route tests |

### 8.5 20 largest source files (lines)

```
1022 functions/src/callable/agreements.ts
 886 apps/customer/src/components/admin/DispatchBoard.tsx
 879 apps/ops/src/components/DashboardView.tsx
 750 apps/ops/src/components/LiveView.tsx
 700 apps/customer/src/components/admin/LeadDetailPanel.tsx
 680 apps/customer/src/components/admin/CameloSyncModal.tsx
 675 apps/customer/src/pages/AirbnbTurnoverPage.tsx
 670 apps/fsm/src/pages/JobPage.tsx
 670 apps/customer/src/components/admin/agreements/NewAgreementModal.tsx
 657 apps/ops/src/lib/live.ts
 635 functions/src/shared/pipeline.ts        (synced copy)
 634 packages/shared/src/domain/pipeline.ts
 631 apps/ops/src/components/MyWeekView.tsx
 610 functions/src/callable/camelo.ts
 607 functions-ops/src/routes/clock.ts
 581 apps/customer/src/components/admin/BookingDetailPanel.tsx
 573 apps/customer/src/lib/firebase/firestore.ts
 556 apps/fsm/src/pages/ProfilePage.tsx
 552 functions/src/shared/agreements.ts      (synced copy)
 551 packages/shared/src/domain/agreements.ts
```

### 8.6 Bundle chunks (min / gzip)

**apps/customer.** Chunks marked ★ are preloaded by `index.html` on every page.

| Chunk | min | gzip |
|---|---|---|
| ★ `vendor-firebase` | 651.9 kB | 196.0 kB |
| ★ `index` (incl. EN+FR locales) | 583.4 kB | 185.0 kB |
| ★ `vendor-charts` (Recharts, admin only) | 403.5 kB | 115.3 kB |
| `AdminPage` (lazy) | 353.7 kB | 73.5 kB |
| `schemas` | 127.7 kB | 38.5 kB |
| ★ `vendor-motion` | 125.2 kB | 40.9 kB |
| ★ `useTranslation` | 55.2 kB | 18.0 kB |
| ★ `index.css` | 41.1 kB | 8.2 kB |
| `Home` | 29.5 kB | 8.7 kB |
| `BookingPage` | 26.4 kB | 4.9 kB |

**apps/fsm:** one `index` chunk, 1,231 kB min (no splitting), plus 24 kB CSS.
**apps/ops:** `index` 408.6 kB / 127.2 kB gz; `ClientPatternsView` 167.4 kB / 50.3 kB gz (lazy); woff fonts ~62 kB each.

---

## 9. Open questions for the human

1. **Is the Email/Password sign-in provider enabled** in the `freshnest-aa51e` Auth console, and does anyone use it? If not, disabling it closes SEC-01 with no rules change.
2. **Stripe:** P3-E29 bans payment steps, but N-4 (2026-10-27) kept `createPaymentIntent`. Can it be removed (R5), or is in-person/deposit payment planned?
3. **Earnings semantics for ODSP/OSAP:** should the cap count *scheduled* shifts (at assignment, in the shift's month) or *worked* hours (at completion/clock-out)? R10 depends on this, and it affects P7 and P13 directly.
4. **Git history purge** for `codebase_export.md` (personal emails), as was done for `.env.production` under ADR-008? It requires everyone to re-clone.
5. **Dev DB triggers (R14):** should previews send real emails/SMS to test inboxes, or always dry-run?
6. **Alerting destination:** who receives production alerts (Lauren's phone/email, Ryan, a shared inbox), and through which channel?
7. **CI credentials:** OK to set up Workload Identity Federation (a one-time console step) and retire the JSON service-account key?
8. **Process fast lane (DOC-02):** would you accept a lighter gate (one strategy, same auditors and tests) for fixes under a day?
9. **Firestore/Functions region:** functions run in `us-central1`. Confirm the Firestore location, and whether Canadian data residency (`northamerica-northeast1`) matters for PIPEDA or client contracts before more PII accumulates.
