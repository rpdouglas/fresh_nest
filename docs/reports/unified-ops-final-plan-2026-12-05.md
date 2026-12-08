# Fresh Nest Co. — Unified `ops.freshnestco.ca`: Review & Final Plan

**Date:** 2026-12-05
**Status:** Phase A. Waiting on owner decisions (§6) before ADR-024 / `P3-E44_PLAN.md` are updated and PR 0 is signed off.
**Reviews:** [`unified-ops-app-plan-2026-12-05.md`](unified-ops-app-plan-2026-12-05.md) (call it "the draft plan"), checked against the code on `feat/P3-E44-pr0-adr-and-plan` (`fd32fc4`).
**Goal (owner, 2026-12-05):** Put all Admin, Ops and FSM functions into one app at `ops.freshnestco.ca`. In Phase 1, Camelo stays the only source for scheduling, hours, pay and billing. A later project replaces Camelo with native Fresh Nest features in the same app.

---

## 1. Verdict on the draft plan

The direction is right and should go ahead: two web apps, a role-gated `ops` app, `functions-ops` left alone while Camelo is live, clean root URLs with redirects from old links, and a 2-pay-week parity gate before Camelo is retired. The draft's corrections to the earlier structure review (P3-E41 already closed, `AdminSectionNav` is dead code, ADR-005 doesn't apply) are all accurate.

The draft has **eight gaps the code audit turned up** (§2) and **three sequencing choices** that add risk without moving the goal forward (§3). Each one is fixable inside the same 2-app target.

---

## 2. Gaps found in the code audit

| # | Finding | Evidence | Why it matters |
|---|---|---|---|
| G1 | **The ops service worker precaches every build chunk.** | `apps/ops/src/lib/serviceWorker.ts:18` lists every `assets/*` file in `FILES`, and `install` runs `cache.addAll(FILES)` | Once Admin is moved in, every phone that installs the PWA (including contractors' phones) downloads all office code: recharts, leaflet and about 18.6k lines of Admin. That defeats the "tiny cleaner bundle" argument for one app. The draft calls this "ensure"; it is a real rewrite. Split precaching per shell (shell + staff chunks only; office chunks cached at runtime after an office sign-in). |
| G2 | **Ops previews and builds have no dev-database routing.** | The `ops` preview job (`.github/workflows/firebase-preview.yml` ~L256) sets no `VITE_FIRESTORE_DB_ID`, and there is no `freshnest-ops-dev` Hosting target (`.firebaserc`) | Admin today has a dev site (`lilypad-freshnest-dev` → `freshnest-dev` DB). If Admin moves into `ops` as-is, every PR preview of Admin would read and write the **production** Firestore. Preview `/api/*` also rewrites to the live `scheduleApi`, which uses live Camelo data. |
| G3 | **`apps/ops` is not TypeScript-strict.** | `apps/ops/tsconfig.app.json` has no `"strict": true`; customer and FSM both do | CLAUDE.md requires strict mode. Strict mode has to be turned on and the 15 Camelo views fixed **before** strict Admin/FSM code moves in. Otherwise the merged app either drops strictness or breaks its own build. |
| G4 | **Admin depends on customer-site libraries that the public site also uses.** | Admin imports `@/lib/firebase/firestore` (12), `@/lib/firebase/firebase` (21), `@/types` (27), `lib/firebase/agreements`, `gallery`, `camelo`, `lib/schemas/bookingSchema`. `AgreementPage`, `Gallery` and `useGalleryPairs` share `agreements`/`gallery` | "Move the folder" isn't enough. Shared types, schemas and Firestore converters must move to `packages/shared` (or a new `packages/web-firebase`) first. Otherwise they get copied into two apps and drift apart. |
| G5 | **The customer PWA will swallow the `/admin` redirect.** | `apps/customer/vite.config.ts` uses `VitePWA` with the default `navigateFallback` (`index.html`) | A Hosting 301 for `/admin/**` never reaches an office user whose installed or cached customer PWA answers the navigation itself. The fix needs three parts: the Hosting redirect, a `navigateFallbackDenylist: [/^\/admin/]`, **and** an in-app `/admin/*` route that calls `window.location.replace('https://ops.freshnestco.ca/…')`. |
| G6 | **Retiring `freshnest-fsm.web.app` with a blanket redirect strands installed apps.** | `apps/fsm` uses Workbox (`vite-plugin-pwa`, `globPatterns` covers html/js) | If `/**` (including `/sw.js`) redirects, the old service worker's update check fails and the installed app keeps serving the cached FSM indefinitely. First deploy a **self-unregistering `sw.js`** with `/sw.js` exempt from the redirect, then redirect everything else. |
| G7 | **`ops` already has a cleaner experience the draft doesn't mention.** | `Root.tsx` plus `useEditor.tsx`: the `role: 'cleaner'` path uses Camelo 6-digit-code `c1.` sessions (decision 0045) → `MyWeekView` (clock-in, door and visit photos). It's off in production only because `SCHEDULE_STAFF="off"` | The unified `/login` and `OpsRoot` need to keep this path working (dormant), or remove it on purpose. It's also the fastest fallback if cleaners ever need ops access before Wave B. Its future `/me/week` will clash with the native FSM `/me/week`, so pick one owner for that route now. |
| G8 | **Two visual systems will collide in one shell.** | `apps/ops/src/index.css` uses Fraunces/Jost/Caveat, a 15px body and automatic **dark mode** (`prefers-color-scheme`). Admin uses Cormorant/Marcellus/DM Sans, is light-only and uses brand tokens | Placing the two token sets side by side (the draft's approach) gives Lauren a sidebar where some pages are dark and some are light, with 6 web-font families loaded. One office theme is needed (§4, PR 2). |

Smaller items to handle along the way:
- **App Check providers differ:** customer uses reCAPTCHA **Enterprise**, FSM uses reCAPTCHA **v3**. Choose Enterprise for `ops` and add `ops.freshnestco.ca` to the key's allowed domains before migrating agreement callables (`enforceAppCheck` in `functions/src/callable/agreements.ts`).
- **Firestore cache mode:** FSM uses `persistentLocalCache`. On a shared office PC, that leaves CRM data in IndexedDB. Initialize Firestore inside each shell: persistent for the staff shell, memory-only for the office shell.
- **i18n size:** 1,018 of roughly 1,736 customer EN keys (59%) are `admin.*`, `galleryAdmin.*` or `reviewsModeration.*`. Moving them out gives the public bundle a large win and should be measured in the PR.
- **Ops CSP is Report-Only** and already lacks `*.cloudfunctions.net`, though `syncMyRole` is called today. Collect reports in PR 1, then **enforce** before Admin moves in (the draft only "updates" it).

---

## 3. Changes to the draft's sequencing

### C1 — Take the customer-site Tailwind v4 upgrade off the critical path *(touches decision D3)*
The goal is to move internal tools to `ops`. Upgrading the **public** site to Tailwind v4 in PR 1 adds the plan's biggest visual-regression risk (scale renames for `rounded`/`shadow`/`blur`, a new default border colour, ring width changes) to SEO pages for Diane, Margaret and Travis, with no benefit to the goal. It also isn't required for the workspace merge: npm workspaces allow different `tailwindcss` versions per workspace (v4 nested under `apps/ops`, v3 under `apps/customer`).
**Recommendation:** Bring `apps/ops` into root workspaces in PR 1 **without** touching `apps/customer`'s Tailwind. After PR 5, `apps/fsm` is gone and `apps/customer` is the only v3 consumer. Then run the customer v4 upgrade as its own small epic (`P3-E45`) with full visual review. ADR-024 then narrows ADR-001 to "customer-only until P3-E45" instead of superseding it in PR 1.
*If you prefer to keep D3 as approved, the rest of this plan still works. Run the customer upgrade as the **last** PR, not the first.*

### C2 — Leave the dead scheduling screens behind instead of porting them *(D4's goal is unchanged)*
`DispatchBoard`, `PayRatesManager`, `ShiftBoardPage`, `MyJobsPage` and `JobPage` aren't used in production. Wave B will rebuild them on the new `clients`/`sites` model (`W1-1`/`W1-2`). Porting them to Tailwind v4 and the new router behind `VITE_NATIVE_SCHEDULING=false` means migrating, testing and maintaining code that will be thrown away, and it keeps a flag path that nobody runs.
**Recommendation:** Don't migrate them. Delete them in the migration PRs (git history and a tag `pre-p3-e44-native-scheduling` keep them). Use `VITE_NATIVE_SCHEDULING` only for **new** Wave B screens. The office sees the same result D4 asked for: one sidebar with Camelo as the only live schedule, pay and billing.

### C3 — Migrate FSM before Admin, and keep "move" separate from "redesign"
FSM's live surface is small (Login, My Leads, Lead, Profile; the app is 6.5k lines). Moving it first proves unified auth, EN/FR i18n, staff-shell bundle isolation and the old-domain retirement on low-traffic users. The Admin move is about 18.6k lines. Do it as a **like-for-like move**, then merge Today and the Command Palette in a separate PR, so a regression points to one cause.

---

## 4. Final Phase 1 plan — one app at `ops.freshnestco.ca`, with Camelo still live

Every PR runs builds, lint, unit tests and E2E for every surface it touches (the CLAUDE.md Phase B list). In every PR, `functions-ops/` and `apps/ops/src/lib/*` (payroll, overtime and invoicing math) stay **unchanged**. All 302 ops web tests, 93 ops function tests and the pretend-Camelo E2E must stay green.

| PR | Scope | Exit gate |
|---|---|---|
| **0 — Governance** | Update ADR-024 (still *Proposed*) and `P3-E44_PLAN.md` with §3 decisions; register P3-E44 in `ACTIVE_CYCLE.md`. | Owner sign-off. |
| **1 — Ops foundation (no UI change)** | Add `apps/ops` (and `apps/ops/e2e`) to root `workspaces`. Delete `apps/ops/package-lock.json`. Fix the root `websocket-driver` audit advisory. Turn on `"strict": true` in `apps/ops` and fix the errors (G3). Wire up `@freshnest/shared`. Add a `freshnest-ops-dev` Hosting target and set `VITE_FIRESTORE_DB_ID=freshnest-dev` on ops previews (G2). Rewrite the SW precache to cover the shell plus a per-shell manifest (G1). Turn on CSP report collection. | 302 + 93 tests and pretend-Camelo E2E pass. `npm audit --omit=dev --audit-level=high` is clean. Ops preview reads `freshnest-dev`. |
| **2 — `OpsRoot`, router, i18n, office theme** | Add `react-router-dom` v7, `react-i18next` (EN/FR), `lucide-react` and Sentry. Build `OpsRoot`: one `/login` (Google for the office; email, password or magic link for staff/contractors; `syncMyRole`), **keeping the dormant Camelo-code `cleaner` path** (G7). Lazy `OfficeShell` with a grouped sidebar and mobile bottom bar wrapping the 15 Camelo views at `/schedule`, `/pay`, `/billing`, `/live`, `/feedback`, plus `?view=*` → path redirects. **One office theme (G8):** remap ops CSS variables (`--surface`, `--ink`, `--nest-teal`…) to Fresh Nest brand values, use brand fonts, a 16px body and light mode only for Phase 1, so the Camelo views restyle without class changes. Lazy `StaffShell` placeholder. Use App Check reCAPTCHA Enterprise. | Axe: 0 critical/serious. Old `?view=` bookmarks resolve. Visual check of all 15 views. Lauren signs in once and sees everything she does today. |
| **3 — Staff shell, retire `apps/fsm`** | Move `LoginPage`, `MyLeadsPage`, `LeadPage`, `ProfilePage`, `StaffAuthProvider`, FSM EN/FR keys and `i18n.test.ts` (EN/FR-only guard) into `/me/leads`, `/me/leads/:id` and `/me/profile`. Staff shell uses persistent Firestore cache; office shell uses memory cache. **Don't port** ShiftBoard, MyJobs, Job or the dashboard placeholder (C2); `OfflineUploadProvider` comes back with Wave B. Change `leadRouting.ts` so staff/contractor links go to `https://ops.freshnestco.ca/me/leads/<id>`. `freshnest-fsm`: self-unregistering `sw.js`, then 301 to `/me/…` (G6). | Contractor sign-in downloads **no** office chunks and makes **no** `/api/*` office calls (checked with the network log in E2E). FR rendering passes for Brenda and Sylvie. 48px tap targets. |
| **4 — Move Admin (like for like)** | First move shared types, schemas and Firestore converters into `packages/shared`/`packages/web-firebase` (G4). Then move the Admin pages, components, hooks, `admin.*`/`galleryAdmin.*`/`reviewsModeration.*` keys and the `e2e-admin` suite to the office routes (`/leads`, `/bookings`, `/agreements`, `/reviews`, `/gallery`, `/reports`, `/staff`, `/checklists`, `/settings`, `/team` (Owner only), `/audit`). Drop `AdminSectionNav`, `DispatchBoard` and `PayRatesManager` (C2). Change `leadRouting.ts` so office links go to `https://ops.freshnestco.ca/leads/<id>`. On `www`: Hosting 301, a `navigateFallbackDenylist` entry and an in-app `/admin/*` redirect (G5); remove Admin code and keys. **Enforce** the ops CSP. | Customer bundle and i18n size reported before and after. `noPricing.test.ts` and customer E2E pass. `e2e-admin` passes on ops. Ryan doesn't see `/team` in the sidebar, palette or direct URL. Gallery upload and agreement callables work on the ops preview. Brand, Linguistic, Data Steward and Security audits pass. |
| **5 — Unified Today and Command Palette** | Merge Admin `NeedsAttentionCard` + `MyLeadsCard` with the Camelo Dashboard alerts into `/today`. `Ctrl/⌘-K` covers CRM records plus the Schedule, Pay and Billing hubs. | Lauren and Ryan persona walk-through: no duplicate tabs. |
| **6 — CI/CD and close** | Collapse the workflows to `customer` + `ops`. Remove the `fsm` jobs and the isolated-lockfile ops install steps. Live smoke test on both domains for Owner, Manager and Contractor. Update `ACTIVE_CYCLE.md`, `HANDOFF.md`, `admin-guide.md`, `staff-guide.md` and CLAUDE.md (monorepo layout, bilingual scope). Write the close report. Delete `apps/fsm/` after the 8-week redirect window. | Phase 1 closes. |
| *(Later)* **P3-E45 — Customer site to Tailwind v4** | The decoupled D3 work (C1). Supersede ADR-001 here. | Full visual and E2E review of the public site. |

**Bilingual scope (D6, unchanged):** The shell, nav, Admin and every `/me/*` screen are EN/FR from the day they land. The 15 Camelo report views stay English-only until each one is rebuilt in Wave C.

---

## 5. Future project: replace Camelo inside the same app

The draft's Waves A–C are sound. Keep them, with these additions:

- **Wave A — Data foundation.** `W0-6` (`applyScheduleChange` with `rev` concurrency, `F18`, `F21`). Unified `clients`/`sites` linked by `cameloClientId`, rates in integer cents (ADR-020). Staff availability and protection rules (P9 hidden windows, P14 2:30pm limit, P7/P13 earnings caps, P8/P15 commute buffers). *Add:* a **nightly Camelo → Firestore mirror** of shifts and timesheets from the start of Wave A. This gives the parity checker months of history, not two weeks.
- **Wave B — Native scheduling and one cleaner onboarding.** Dispatch, recurring series, Shift Board claim with eligibility checks, bilingual day-before SMS. `/me/week`, `/me/shifts`, `/me/jobs/:id`, GPS clock-in and geo-tagged photos with an offline queue, built **new** (not the parked FSM code). *Add:* decide whether the existing Camelo-code `MyWeekView` (G7) is the shadow-run interface or is deleted when native `/me/week` ships. It must not be both.
- **Wave C — Native timekeeping and cutover.** Timesheet approval. Move the 15 reports one at a time to native data, adding EN/FR keys as each one moves. Gate: **2 consecutive pay weeks match Camelo** on hours, overtime, pay and invoice totals. Then delete `functions-ops`, the `/api/*` rewrites, `c1.` sessions, `SCHEDULE_STAFF` and `CAMELO_TOKEN`, archive `schedule*`, and cancel Camelo.

End state: 2 apps, 1 Cloud Functions codebase, 1 design system, no Camelo.

---

## 6. Decisions needed from the owner

1. **C1:** Move the customer-site Tailwind v4 upgrade off the critical path (a separate P3-E45 after Phase 1)? *Recommended: yes.*
2. **C2:** Delete the unused native scheduling screens instead of porting them behind a flag? *Recommended: yes.*
3. **C3:** Migrate FSM (PR 3) before Admin (PR 4)? *Recommended: yes.*
4. **G2:** On ops preview channels, Admin uses `freshnest-dev`. Should the Camelo views on previews hit **live Camelo** (read-only use by office only, same as today) or the **pretend-Camelo** stub? *Recommended: live, office-only, since that's how previews work today.*
5. **G8:** Office theme for Phase 1 = Fresh Nest brand, light mode only (ops dark mode is paused until it can be applied to every screen)? *Recommended: yes.*
