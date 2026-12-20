# Fresh Nest Co. — State of the Application & Roadmap Audit

**Date:** 2026-12-10 · **Commit Audited:** `458896f` (`main`, post-PR #112 / `P3-E50`)
**Scope:** Full read-only deep dive across `apps/customer`, `apps/ops`, `packages/shared`, `functions/`, `functions-ops/`, `hosting/fsm-redirect`, CI/CD workflows, security rules, and all project documentation.
**Permanent Constraints Verified:** EN/FR only (no Arabic; enforced by `apps/ops/src/i18n/i18n.test.ts`), no public prices/discounts (`P3-E29`; enforced by `apps/customer/src/i18n/noPricing.test.ts`), `apps/customer` Tailwind v3 vs `apps/ops` Tailwind v4 (`ADR-024`), Camelo isolation (`ADR-022`), and `America/Toronto` / integer-cents conventions (`ADR-020`).

---

## 1. Executive Snapshot

### Overall Health by Component

| Component | Status | Verified Health & What Is Live | Key Gaps |
| :--- | :--- | :--- | :--- |
| **Public Customer Site** (`apps/customer`) | 🟢 **Strong & Live** (`www.freshnestco.ca`) | Quote-first intake (`P3-E29`), bilingual EN/FR, WCAG 2.1 AA / P3 Margaret 48px targets & 16px text, Firebase App Check (`apps/customer/src/lib/firebase/firebase.ts:19-27`), live before/after gallery (`SHOW_GALLERY = true`, `apps/customer/src/lib/config.ts:22`), client e-agreements (`/agreement/:token`, `P3-E39`), `/admin/*` redirects (`firebase.json:21-24`), Tailwind v3.4.19 boundary intact (`apps/customer/package.json:27`). | `SHOW_REVIEWS = false` & `SHOW_TEAM = false` (`config.ts:23-24`); signed-out `/leave-review` broken at read/write (`LeaveReviewPage.tsx:41,60`, `F19`); no build-time pre-rendering (`F6`); unused `@stripe/*` dependencies (`apps/customer/package.json:18-19`). |
| **Unified Ops Hub & Admin** (`apps/ops`) | 🟢 **Very Strong & Live** (`ops.freshnestco.ca`) | 2-app architecture (`ADR-024`, `P3-E44`), TypeScript `strict: true`, Tailwind v4.3.3 (`apps/ops/package.json:23,25`), shell-only PWA SW, `/today` Command Center (`P3-E45`), Sales Pipeline (`P3-E40`), Won Lead → Camelo Bridge (`P3-E42`), Attendance Tracker (`P3-E47`), Auto-Approve Timesheets (`P3-E48`), Upcoming Week Capacity (`P3-E49`), Partner Timesheet Duplication (`P3-E50`), Live Board, Payroll, Invoicing + QBO CSV, Client Feedback. | **Zero Firebase App Check initialization** (`apps/ops/src/lib/firebase.ts:1-175`); **Sentry silently disabled in prod** (`deploy-ops.yml:91-99` omits `VITE_SENTRY_DSN`); `freshnest-ops` CSP still `Report-Only` (`firebase.json:90`). |
| **Staff Workspace & Retired FSM** (`apps/ops/src/staff/`, `hosting/fsm-redirect`) | 🟡 **Partial by Design (Phase 1)** | `hosting/fsm-redirect/index.html:64-99` unregisters legacy SWs, clears caches, and redirects to `ops.freshnestco.ca/me/*`. Bilingual `/me/leads`, `/me/profile`, and `TermsConsentOverlay` (`P3-E40`) are live for contractors/staff. | Cleaner **My week / GPS clock-in / visit photos** remain dormant (`SCHEDULE_STAFF=off`) until Wave B; regular cleaners still use Camelo mobile app. |
| **Shared Domain Package** (`packages/shared`) | 🟢 **Healthy** | Single source of truth for types, roles, `time.ts`/`money.ts` (`ADR-020`), `autoApprove.ts`, `capacity.ts`, and eligibility/pipeline helpers. | `functions/scripts/sync-shared.cjs:19-23` copies unused `autoApprove.ts`/`capacity.ts` into `functions/src/shared/`; `firebase-preview.yml:88-90` omits `'packages/shared/**'` from the `ops_functions` path filter. |
| **Default Cloud Functions** (`functions/`) | 🟢 **Healthy** (`codebase: "default"`) | 156/156 unit tests passing; Resend + Reply-To live (`P3-E30` partial), Twilio SMS alerts (`HOTFIX-04`), e-agreement signing & PDF (`P3-E39`), Won→Camelo callables (`P3-E42`), daily Firestore export (`W0-5`), audit triggers (`P3-E37`). | `functions/src/scheduled/reviews.ts:62` still defaults `CLIENT_APP_URL` to `https://lilypad-freshnest.web.app` (`F7`); no-op `onStaffUpdatedTrigger` still deployed (`F17`); owner quote email missing short `Ref #` & server `preferredDate` check (`F14`). |
| **Ops Cloud Functions** (`functions-ops/`) | 🟢 **Healthy** (`codebase: "ops"`) | 102/102 tests passing (incl. `firebase.json` rewrite parity & byte-for-byte `autoApprove.ts`/`capacity.ts` parity); `scheduleApi` + hourly `autoApproveTimesheets` (`P3-E48`), live `admins/{email}` auth verification, auto-deploy + `/api/health` SHA check (`deploy-ops.yml`). | Stays intentionally isolated on `firebase-admin` 14 until Wave C Camelo retirement (`ADR-022`). |

### Verified Build, Lint & Test Results (`HEAD = 458896f`)

All 8 core checks ran clean with **769 unit tests passing, 0 failures**:

| Check | Result | Notes |
| :--- | :--- | :--- |
| `npm run build` (`apps/customer` + `apps/ops`) | ✅ PASS | Non-blocking Vite 8 warnings (`__dirname` in `apps/customer/vite.config.ts:54`, `vite-plugin-pwa` Rolldown notice). |
| `npm run lint` (`eslint` + `oxlint`) | ✅ PASS | 0 errors (4 non-blocking React Compiler warnings in `apps/ops`). |
| `npm run test:customer` | ✅ PASS | **13/13** files, **68/68** tests (incl. `noPricing.test.ts`). |
| `npm run test:ops` | ✅ PASS | **64/64** files, **443/443** tests (incl. `i18n.test.ts` EN/FR guard & `P3-E47`–`E50` suites). |
| `npm run build:ops:functions` + `test:ops:functions` | ✅ PASS | **102/102** tests (incl. rewrite & shared-domain parity). |
| `npm --prefix functions run build` + `test` | ✅ PASS | **22/22** files, **156/156** tests. |
| Emulator & Playwright E2E (`test:customer:rules`, `test:customer:e2e`, `test:ops:e2e`) | ⏭️ Skipped in offline sandbox | Require Java/Firebase emulators or online Chromium `v1248`; verified in CI (`firebase-preview.yml`, `firebase-deploy.yml`, weekly `e2e.yml`) and `P3-E49` (`24/24`) / `P3-E50` (`7/7`) close reports. |

### Top 5 Gaps & Risks

1. **CRITICAL — `apps/ops` Has Zero Firebase App Check Initialization, Blocking `F9` Firestore Enforcement** *(Security / Engineering / P12 Lauren, P16 Ryan)*
   - `apps/customer/src/lib/firebase/firebase.ts:4,19-24` initializes `ReCaptchaEnterpriseProvider` via `VITE_RECAPTCHA_SITE_KEY` (injected in `.github/workflows/firebase-deploy.yml:142`).
   - However, `apps/ops/src/lib/firebase.ts:1-175` has **no `initializeAppCheck` call**, and `.github/workflows/deploy-ops.yml:91-99` does **not** pass `VITE_RECAPTCHA_SITE_KEY`.
   - Because `apps/ops` reads/writes Firestore directly via `getOpsDb()` (`apps/ops/src/lib/firebase.ts:64-69`) for all Admin CRM pages and `/me/*`, **enforcing App Check on Firestore (`F9`) to prevent quote-form SMS pumping would immediately break `ops.freshnestco.ca`**. (`firebase.json:91` CSP already whitelists `www.google.com`, `www.gstatic.com`, and `recaptcha.google.com`, making the fix a quick prerequisite PR.)
2. **`firestore.dev.rules` Is Severely Out of Sync with `firestore.rules`** *(Engineering / P12 Lauren, P16 Ryan)*
   - `firestore.dev.rules:46-98` is missing the entire Admin Booking Creation (`P3-E3`) `allow create` branch (`firestore.rules:105-155`) and `stripePaymentIntentId`/`stripeChargeStatus` checks (`firestore.rules:95-98`), while still permitting client-side `/staff` creates (`firestore.dev.rules:170` vs `firestore.rules:228-229`, `F15`/`H8`).
   - Additionally, `.github/workflows/firebase-preview.yml:74-80` omits `'firestore.dev.rules'` from the `rules` path filter (unlike `firebase-deploy.yml:58`).
3. **Signed-Out `/leave-review` Flow Is Broken + Sends Legacy `.web.app` Links** *(P1 Diane, P3 Margaret, P5 Sophie, P6 Gallagher, P12 Lauren)*
   - `functions/src/scheduled/reviews.ts:62` defaults `CLIENT_APP_URL` to `https://lilypad-freshnest.web.app` (`F7`).
   - `apps/customer/src/pages/LeaveReviewPage.tsx:41,60` reads `jobs/{jobId}` and `bookings/{bookingId}` directly from the browser, which `firestore.rules:240` and `firestore.rules:158` deny for signed-out clients; `submitReview` also fails updating `job.reviewSubmitted` (`F19`).
4. **Production Sentry Silently Disabled on `ops.freshnestco.ca` + Report-Only CSP** *(Engineering / P12 Lauren, P16 Ryan)*
   - `.github/workflows/deploy-ops.yml:91-99` omits `VITE_SENTRY_DSN` and Sentry source-map uploads (both exist in `firebase-deploy.yml:143-157`), so `initOpsSentry()` (`apps/ops/src/lib/sentry.ts:11-12`) silently no-ops in production.
   - `firebase.json:90` still serves `Content-Security-Policy-Report-Only` for `freshnest-ops`.
5. **Overdue Wave 0 Gates & Unstarted Wave A Camelo Mirror** *(Compliance / Strategic / P7–P16)*
   - Overdue since ~2026-11-11: `F18` (`firestore.rules:39-43` tolerant `lastChangeOk()`), `F21` (`ADR-019` E2E PR trial review), plus open `F13` (`keys().hasOnly` on public `bookings` create) and `W0-6` (server-checked schedule writes).
   - Wave A nightly Camelo→Firestore/GCS mirror and ESA 3-year history archive have not started, and real-device iOS/Android PWA web push + offline clock-in remain unproven (`docs/reports/camelo-replacement-gap-report-2026-12-05.md:15,101`).

---

## 2. Documentation Drift & Cleanup Checklist

| File & Line(s) | Verified Drift | Required Cleanup |
| :--- | :--- | :--- |
| `docs/HANDOFF.md:3,12-31,126-127` | Frozen at `2026-12-06` (`9fe5d3a` / `P3-E44`–`E45`); omits `P3-E47`, `P3-E48`, `P3-E49`, and `P3-E50`. | Update date, `main` SHA (`458896f`), §1 completed table, and §5 specs/reports lists. |
| `docs/projects/P3-E46.md:1-4` (+ `docs/plans/P3-E46_PLAN.md`) | Still marked `🟡 Phase A — Planning`; superseded by `P3-E48` (Automated Timesheet Approval). | Mark **Superseded by P3-E48** and move to `docs/archive/`. |
| `docs/ACTIVE_CYCLE.md:5,37,157` | Line 5 dates `HANDOFF.md` `2026-12-06`; line 37 says `P3-E1–P3-E44`; line 157 (`F17`) lists `firebase deploy --only functions --force` (missing `:default` per ADR-022). | Update active range to `P3-E1–P3-E50` (`P3-E46` superseded) and fix `F17` command to `--only functions:default --force`. |
| `user-guide/admin-guide.md:3,36-37,66,79,384` | Dated `2026-12-06`; omits **Capacity** (`/schedule?view=capacity`) & **Attendance** (`/attendance`) nav items; **missing the P3-E47 Attendance section** (cross-referenced at line 384); line 66 says `Pipeline tab` (now **Leads**); line 79 says `Dispatch Board` (deleted in `P3-E44`). | Add P3-E47 Attendance section, add Capacity/Attendance nav bullets, update date, and fix stale tab/screen names. |
| `user-guide/booking-guide.md:3,22-28` | Last updated `2026-09-30`; omits the `P3-E39` client e-agreement signing step (`/agreement/:token`) after quote acceptance. *(Note: `/blog` at line 35 is valid — served by `apps/customer/src/App.tsx:103-104`.)* | Add e-agreement signing step and update date. |
| `docs/design-system.md:7,10` | Still references retired `apps/fsm`. | Update to 2-app architecture (`apps/customer` + `apps/ops`). |
| `docs/firestore-schema.md:2,100` | Header says `v2.9 \| 2026-12-09 (P3-E49)` even though `P3-E50` updated §17.1 on `2026-12-10`; line 100 says `signs in to FSM`. | Bump header to `v2.10` (`2026-12-10`, `P3-E50`); change `FSM` → `ops.freshnestco.ca/me/*`. |
| `docs/COMPLIANCE.md:272` | Stale `apps/fsm/src/lib/firebase.ts` path *(human-maintained document)*. | Request owner authorization to update to `apps/ops/src/lib/firebase.ts`. |
| `docs/runbooks/ops-migration.md:149` | Says `(or wait for Phase 2 apps/fsm)`. | Update to `Wave B ops.freshnestco.ca/me/*`. |
| `docs/gap-analysis/GAP_ANALYSIS_2026-10-27.md:476,564` | `W1-6` and §7 #14 reference retired `apps/fsm`. | Add note pointing to `ADR-024` (`ops.freshnestco.ca/me/*`). |
| `firestore.rules:280` & `firestore.dev.rules:221` | Stale `// N-2 (PENDING HUMAN APPROVAL)` comment (deployed in `HOTFIX-07`). | Remove stale comment in next human-approved rules PR. |
| `apps/customer/src/App.tsx:41,61` & `functions/scripts/sync-shared.cjs:8` | Stale comments (`React Router v6`, `/admin — Admin Dashboard`, `apps/fsm`). | Clean up comments during next touch. |

---

## 3. Backlog & Active Cycle Audit

### A. Open & Partial Epics

| Epic | Name | Personas / Area | Real Status | Verification & Action |
| :--- | :--- | :--- | :--- | :--- |
| **P3-E46** | Rule-Based Bulk Timesheet Approval | P12, P16 | **Stale/Drop** | Fully superseded by `P3-E48`. Archive spec & plan. |
| **P3-E30** | Business Email Setup (Zoho + Resend) | P1–P6, P12 | **Blocked on Human** | Resend + Reply-To live (`PR #66`, `#70`). Zoho inboxes (`hello@`, `hr@`, `lauren@`) + `REPLY_TO_EMAIL` switch + `hr@` Careers follow-up await owner (`H2`). |
| **P3-E37 PR 3** | Audit Everywhere — Require `lastChange` | Compliance / Eng | **Ready** *(⚠️ Overdue)* | `firestore.rules:39-43` still allows missing `lastChange`. Bundle with `F18`/`F15`/`F13` rules PR. |
| **P3-E27 (B2/C/D)** | Employee Onboarding System (remaining slices) | P7–P15, P12 | **Deferred → Wave B** | A1/A2/B1 done; fold B2/C/D into `W1-3`/`W1-5` on `ops.freshnestco.ca/me/*` pending owner OK. |
| **P3-E16 / E22** | Dynamic Pricing Engine / Pricing Web Worker | P12 | **Stale/Drop** | Conflicts with permanent `P3-E29` no-public-pricing rule; drop or re-scope strictly as an internal office estimator post-cutover. |
| **P3-E26** | Quote-First Booking System | P1–P6, P12, P16 | **Done-unclosed (re-scope)** | Public quote-first intake (`P3-E29`), Sales Pipeline (`P3-E40`), and e-agreements (`P3-E39`) are live. Close or re-scope to formal Quote PDF/Deposit (Wave 4). |
| **P3-E15** | Data Retention & PIPEDA Right-to-Erasure | Compliance / P1–P15 | **Ready (Backlog)** | Privacy policy promises 7-year retention & erasure (`F12`); prioritize post-Wave B/C cutover. |
| **P3-E12** | Bilingual SEO — `/fr/` Path Routing | P1, P5 | **Backlog (Wave 4)** | Requires ADR `D4`; pair with `F6` pre-rendering. |
| **P3-E10, E11, E13, E14, E17, E23–E25, E28** | Growth & Architecture Backlog | Various | **Backlog (Wave 4+)** | Hold until after Camelo cutover (`P3-E14` superseded by Wave B native scheduler `W2-*`). |

### B. Follow-Ups (`F1`–`F23` from `docs/ACTIVE_CYCLE.md:139-163`)

| # | Summary | Personas / Area | Real Status | Action |
| :--- | :--- | :--- | :--- | :--- |
| **F1** | Zoho Mail inboxes + `REPLY_TO_EMAIL` → `hello@` | P1–P6, P12 | **Blocked on Human** | Tracked under `H2` / `P3-E30`. |
| **F2** | Confirm `OWNER_PHONE` receives SMS | P12 | **Blocked on Human** | Tracked under `H3`. |
| **F3** | Lowercase booking emails backfill | P1–P6 | **Closed** | Verified done `2026-10-28`. |
| **F4** | Manual run of weekly E2E + daily Security Audit | Engineering | **Blocked on Human** | 2 clicks in GitHub Actions UI. |
| **F5** | Repair Playwright E2E suite | Engineering | **Closed** | Verified done `2026-10-28` (`ADR-019`). |
| **F6** | Build-time pre-rendering for non-JS crawlers | P1–P6 (SEO) | **Ready (Needs ADR)** | Defer to Wave 4 or pair with `P3-E12`. |
| **F7** | Fix `reviews.ts:62` URL → `www.freshnestco.ca` | P1–P6 | **Ready** | Quick Win PR (pair with `F19`). |
| **F8** | Optional `.web.app` → `www.freshnestco.ca` redirect | P1–P6 (SEO) | **Blocked on Human** | Optional Firebase Hosting Console tweak. |
| **F9** | Enforce App Check on Firestore (SMS-pumping guard) | Security / P12, P16 | **Blocked on Code + Human** | **MUST wire App Check into `apps/ops` FIRST**, then enforce in Console. |
| **F10** | Rethink auto-created unused referral codes | P1–P6 | **Deferred → P3-E10** | Revisit when loyalty/referrals starts. |
| **F11** | Record quoted price & quote sent/accepted | P12, P16 | **Closed** | Shipped in `P3-E40` (`PR #76`). |
| **F12** | Enforce 7-year retention & Law 25 privacy officer | Compliance | **Deferred → P3-E15** | Pair with `P3-E15`. |
| **F13** | Add `keys().hasOnly([...])` to public `bookings` create | Security | **Ready (Human Rules OK)** | Bundle into Security Rules PR. |
| **F14** | Server `preferredDate` check + `Ref #` in owner email | P12, P16 | **Ready** | Date UI fixed (`P3-E38`); finish server check + `Ref #` in Quick Win PR. |
| **F15** | Re-sync `firestore.dev.rules` with `firestore.rules` | Engineering | **Ready (Human Rules OK)** | Bundle into Security Rules PR (`H8`). |
| **F16** | Optional `FRESHNEST_SA_JSON` for agent scripts | Engineering | **Blocked on Human** | Optional GCP Console step. |
| **F17** | Delete no-op `onStaffUpdatedTrigger` (`functions:default`) | Engineering | **Ready (Human Deploy)** | Remove export + run `firebase deploy --only functions:default --force`. |
| **F18** | Require `lastChange` stamp in `firestore.rules` | Compliance / Eng | **Ready** *(⚠️ Overdue)* | Bundle into Security Rules PR. |
| **F19** | Fix signed-out `/leave-review` read & `reviewSubmitted` | P1–P6, P12 | **Ready** | Move review lookup & flag to server callable/trigger in Quick Win PR. |
| **F20** | Admin desktop screenshot baselines | Engineering | **Closed** | Closed by `P3-E43` (`2026-12-01`). |
| **F21** | `ADR-019` E2E PR trial review ADR | Engineering | **Ready** *(⚠️ Overdue)* | Inspect last ~20 CI runs of `e2e` and promote to required check. |
| **F22** | Run `migrate-money-to-cents.cjs` | Engineering | **Closed** | Verified done `2026-10-28`. |
| **F23** | Remove legacy dollar fields & normalizers | Engineering | **Closed** | Verified done `2026-10-28`. |

### C. Human-Waiting Items (`H2`–`H13` from `docs/HANDOFF.md:47-58`)

| # | Item | Personas / Area | Real Status | Next Action |
| :--- | :--- | :--- | :--- | :--- |
| **H2** | Zoho Mail inboxes (`hello@`, `hr@`, `lauren@`) + `REPLY_TO_EMAIL` | P1–P6, P12 | **Blocked on Human** | Owner decides Zoho vs Gmail+Resend. |
| **H3** | Confirm `OWNER_PHONE` SMS delivery | P12 | **Blocked on Human** | Verify secret / test SMS. |
| **H6** | Service rates, Lead/Trainee/break billing, island travel times | P4, P5, P12, P15 | **Blocked on Human** | Required before Wave B scheduler (`W2-*`). |
| **H8** | Approve `firestore.dev.rules` re-sync (`F15`) | Engineering | **Ready (Human Rules OK)** | Merge bundled Security Rules PR. |
| **H9** | Publish lawyer/FR-reviewed Draft v3 agreements + 3-client pilot | P1, P5, P12 | **Blocked on Human** | Content sign-off + pilot send. |
| **H10** | Enter Lauren/Ryan mobile & language in `/team`; confirm SLAs; run pipeline backfill | P12, P16 | **Blocked on Human** | 10-min admin setup + backfill script. |
| **H11** | 1-click GitHub archive of `rpdouglas/blurb` + optional QBO spot-check | Engineering / P12 | **Blocked on Human** | GitHub Settings → Danger Zone → Archive. |
| **H12** | Verify `freshnest-dev` dry-run banner & live `P3-E42` Won→Camelo sync | P12, P16 | **Blocked on Human** | Test 1 real Won lead in prod. |
| **H13** | Contractor policy decision (`Q6`: sales-only vs agreements) | P12, Compliance | **Blocked on Human** | Clarifies Wave B `W1-3`/`W1-5` scope. |

---

## 4. Prioritized Next-Steps Roadmap

### A. Quick Wins (≤ 1–2 days each)

1. **`apps/ops` App Check + Sentry + CI Path-Filter PR** *(Security / Engineering — P12, P16)* — **Effort: S**
   - Wire `initializeAppCheck` (`ReCaptchaEnterpriseProvider`) into `apps/ops/src/lib/firebase.ts` and inject `VITE_RECAPTCHA_SITE_KEY` + `VITE_SENTRY_DSN` (plus optional source-map upload) in `.github/workflows/deploy-ops.yml:91-99`. **Unblocks safe `F9` Firestore enforcement** and activates prod error tracking on `ops.freshnestco.ca`.
   - Add `'firestore.dev.rules'` to `.github/workflows/firebase-preview.yml:74-80` (`rules` filter) and `'packages/shared/**'` to lines `88-90` (`ops_functions` filter).
2. **Documentation Hygiene PR** *(Engineering — P12, P16)* — **Effort: S**
   - Clear all drift items in §2 (`HANDOFF.md`, `ACTIVE_CYCLE.md`, `user-guide/admin-guide.md` incl. P3-E47 Attendance section, `user-guide/booking-guide.md`, `design-system.md`, `firestore-schema.md`, `ops-migration.md`, archive `P3-E46`).
3. **Human-Approved Security Rules Bundle PR** *(Compliance / Security — P12, P16)* — **Effort: S**
   - Bundle `F18` (`lastChange` required in `firestore.rules:39-43`), `F15`/`H8` (re-sync `firestore.dev.rules` with `firestore.rules` incl. Admin Booking Creation), `F13` (`keys().hasOnly` on public `bookings` create), and stale `N-2` comment removal into one reviewable PR.
4. **Customer Site Polish & Review Flow Fix** *(P1–P6, P12)* — **Effort: S**
   - Fix `F7` (`reviews.ts:62` → `https://www.freshnestco.ca`), `F19` (server callable/trigger so signed-out `/leave-review` loads and marks `reviewSubmitted: true`), `F14` (short `Ref #` in owner quote email + server `preferredDate` check), `F17` (remove `onStaffUpdatedTrigger`), and uninstall unused `@stripe/*` deps from `apps/customer/package.json:18-19`.
5. **`F21` E2E PR Trial Review ADR** *(Engineering)* — **Effort: S**
   - Audit recent `firebase-preview.yml` / `e2e.yml` pass rates and write the follow-up ADR promoting `e2e` to a required PR check (`ADR-019 §5`).

### B. Next 2–4 Weeks (Recommended Sequence)

| Order | Epic / Initiative | Personas | Dependencies | Effort | Why Now |
| :---: | :--- | :--- | :--- | :---: | :--- |
| **1** | **Wave A Kickoff — Nightly Camelo Mirror & ESA 3-Year History Export** | P12, Compliance | None | **S–M** | Starts accumulating ground-truth snapshots in Firestore/GCS immediately so Wave C's 2-pay-week parity gate has months of history and Ontario ESA 3-year records are archived before cutover. |
| **2** | **`W0-6` — Server-Checked Schedule Write Path (`applyScheduleChange`)** | Engineering, P12 | None | **M** | Optimistic concurrency (`rev`) + rules denying direct client schedule writes; hard prerequisite before building native scheduling (`W2-1`). |
| **3** | **`W1-1` & `W1-2` — Unified `clients` & `sites` Records** | P12, P16, P4, P5 | Wave A mirror | **M–L** | Native client/site collections linked via `cameloClientId`, integer-cent client rates replacing `scheduleClientRates`, `schedulePlaces` geocoding reuse, and restricted access-code subcollection. |
| **4** | **`W1-3` & `W1-4` — Staff Profiles, 4-State Availability & Time-Off Inbox** | P7–P15, P12, P16 | `H13` (contractor Q6), `P3-E27` fold OK | **M–L** | Builds on `P3-E47` Attendance & existing `blockedWindows` (preserving P9 Mike's hidden shifts & P7/P13 ODSP/OSAP meters); adds Ontario ESA leave types and office approval inbox. |

### C. Strategic / Wave B–C Horizon

- **Wave B — Native Cleaner App (`ops.freshnestco.ca/me/*`) & Native Scheduler (`W2-1`–`W2-8`):**
  - **Highest-Risk Blockers:** (1) Unproven real-device iOS 16.4+ Home-Screen PWA push + offline clock-in on cleaner phones (`camelo-replacement-gap-report-2026-12-05.md:15,101`); (2) unanswered owner scoping questions on daily cleaner Camelo habits, payroll export, and rounding; (3) `H6` island travel times & service rates.
  - **Deliverables:** Bilingual `/me/week` & `/me/jobs/:id` (`P11` Brenda, `P14` Sylvie), GPS clock-in/out (`W3-1`), timestamped visit photos, multi-cleaner scheduler, recurring series, and drive-time engine (Cornwall Island / Akwesasne / Snye QC).
- **Wave C — Report-by-Report Cutover & Camelo Retirement (`W3-1`–`W3-10`):**
  - Repoint the 15 `apps/ops` reports one by one from Camelo (`functions-ops`) to native Fresh Nest data (adding EN/FR `t()` keys as each view switches), pass **2 consecutive matching pay weeks**, then retire `functions-ops/` & `CAMELO_TOKEN`.
- **Dedicated Post-Cutover / Parallel Projects:**
  - `apps/customer` Tailwind CSS v3 → v4 upgrade (dedicated project per `ADR-024`).
  - `P3-E15` (PIPEDA 7-year retention & right-to-erasure, `F12`).
  - `F6` (build-time pre-rendering) & `P3-E12` (bilingual `/fr/` path-based SEO).

### D. Creative / High-ROI Ideas Not Yet in the Backlog

1. **Quote-to-Capacity Slot Picker (`P12` Lauren, `P16` Ryan, `P2` Travis):** Surface `P3-E49` open Mon–Sat slots directly inside `LeadDetailPanel` (`/leads/:id`) with a 1-click **Insert EN/FR open slots** button for SMS/email follow-up — cuts quote-to-booking time in half.
2. **Attendance → Capacity Auto-Overlay (`P12` Lauren, `P16` Ryan):** Automatically feed `P3-E47` `scheduleAttendance` absences into `P3-E49` Capacity so affected days/teams flag open-capacity reductions without manual `-`/`+` overrides.
3. **One-Tap "Enable Reviews" Launch Kit (`P1` Diane, `P3` Margaret, `P5` Sophie, `P12` Lauren):** Once `/leave-review` (`F7` + `F19`) is fixed, add a post-visit review-request button in `ops` (linked to `P3-E41` Feedback/Kudos) to collect 5–10 real EN/FR client reviews and flip `SHOW_REVIEWS = true`.
4. **Live Board "Running Late" Client SMS (`P1` Diane, `P3` Margaret, `P6` Gallagher, `P12` Lauren):** Add a 1-tap bilingual *"Your Fresh Nest team is running ~15 min behind"* SMS action on `LiveView` late cards using the existing Twilio integration.
5. **Promote `ops.freshnestco.ca` CSP from Report-Only to Enforced (`Security / Engineering`):** After wiring App Check & Sentry into `apps/ops`, verify zero CSP violations and upgrade `firebase.json:90` to enforced `Content-Security-Policy`.

---

## 5. Decisions Needed from the Owner

1. **Hold `F9` Firestore App Check Enforcement Until `apps/ops` App Check PR Merges:** Confirm the reCAPTCHA Enterprise site key authorizes `ops.freshnestco.ca`, let us merge the `apps/ops` App Check PR, and *then* enforce App Check on Firestore.
2. **Approve the Bundled Security Rules PR + One-Off `F17` Deploy + `COMPLIANCE.md:272` Edit:** Single review for `F18` (`lastChange` required), `F15`/`H8` (`firestore.dev.rules` sync), and `F13` (`keys().hasOnly`); one-off `firebase deploy --only functions:default --force` for `F17`; authorization to update the stale `apps/fsm` path in `docs/COMPLIANCE.md:272`.
3. **Answer Camelo Replacement Scoping Questions (`docs/reports/camelo-replacement-gap-report-2026-12-05.md` §6):**
   - Which Camelo features do cleaners use daily (chat, shift swaps, open shifts, time off)?
   - What payroll export format does your bookkeeper/payroll system expect?
   - Current Camelo monthly cost/plan (for ROI prioritization)?
   - Preferred cutover style (big-bang vs per-team)?
   - Quarter-hour rounding rule?
4. **Clear Pending Operator Steps (`H2`–`H13` & `P3-E48` Rollout):**
   - `H2`/`P3-E30`: Proceed with Zoho Mail (`hello@`/`hr@`/`lauren@`) or keep Gmail + Resend?
   - `H3`: Confirm `OWNER_PHONE` SMS delivery.
   - `H6`: Provide service rates, Lead/Trainee/break billing rules, and island travel times.
   - `H9`: Publish lawyer/FR-reviewed Draft v3 agreements + run 3-client pilot.
   - `H10`: Add Lauren/Ryan mobile numbers & alert languages in `/team`; confirm SLAs; run `backfill-booking-pipeline.cjs`.
   - `H11`: 1-click archive `rpdouglas/blurb` on GitHub.
   - `H12`: Verify `freshnest-dev` dry-run banner and run 1 live `P3-E42` Won→Camelo sync.
   - `H13`: Confirm contractor policy (`Q6`: sales/lead-only vs contractor agreements).
   - `P3-E48`: Decide timing to move `autoApproveTimesheets` from `Off` → `Dry-run` → `Live`.
